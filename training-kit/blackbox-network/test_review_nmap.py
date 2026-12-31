import contextlib
import io
from pathlib import Path
import tempfile
import unittest

from review_nmap import compare, main, read_report


def report(state="open", *, start=100, end=101, grouped=False):
    port = (f'<extraports state="{state}" count="1"/>' if grouped else
            f'<port protocol="tcp" portid="8088"><state state="{state}"/></port>')
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE nmaprun>
<?xml-stylesheet href="file:///unused.xsl" type="text/xsl"?>
<nmaprun scanner="nmap" start="{start}">
  <scaninfo type="connect" protocol="tcp" numservices="1" services="8088"/>
  <host><status state="up"/><address addr="127.0.0.1" addrtype="ipv4"/>
  <ports>{port}</ports></host>
  <runstats><finished time="{end}" exit="success"/><hosts up="1" down="0" total="1"/></runstats>
</nmaprun>'''


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.before = Path(self.tmp.name) / "before.xml"
        self.after = Path(self.tmp.name) / "after.xml"
        self.before.write_text(report(), encoding="utf-8")
        self.after.write_text(report("closed", start=102, end=103, grouped=True), encoding="utf-8")

    def test_single_port_explicit_and_aggregated(self):
        self.assertEqual(compare(self.before, self.after), ("open", "closed"))
        with contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(main([str(self.before), str(self.after)]), 0)
        self.assertIn("not proof of execution", output.getvalue())

    def test_closed_explicit(self):
        self.after.write_text(report("closed", start=102, end=103), encoding="utf-8")
        self.assertEqual(compare(self.before, self.after), ("open", "closed"))

    def test_filtered_is_not_closed(self):
        self.after.write_text(report("filtered", start=102, end=103), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(main([str(self.before), str(self.after)]), 1)
        self.assertIn("not established", output.getvalue())

    def test_same_open_is_not_success(self):
        self.after.write_text(report("open", start=102, end=103), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(main([str(self.before), str(self.after)]), 1)

    def test_order_required(self):
        with self.assertRaises(ValueError):
            compare(self.after, self.before)

    def test_rejects_wrong_scope_and_incomplete_xml(self):
        original = report()
        mismatches = [
            original.replace('addr="127.0.0.1"', 'addr="192.168.56.100"'),
            original.replace('services="8088"', 'services="8088,8089"'),
            original.replace('portid="8088"', 'portid="8089"'),
            original.replace('type="connect"', 'type="syn"'),
            original.replace('total="1"', 'total="2"'),
            original.replace('exit="success"', 'exit="error"'),
            original.replace('state="up"', 'state="down"'),
            original.replace('state="open"', 'state="unknown"'),
            original.replace('</ports>', '<extraports state="closed" count="1"/></ports>'),
            original.replace('</host>', '</host><host/>'),
            original.replace('services="8088"/>', 'services="8088"/><scaninfo/>'),
            report("closed", grouped=True).replace('count="1"', 'count="2"'),
            original.replace('<!DOCTYPE nmaprun>', '<!DOCTYPE nmaprun SYSTEM "file:///etc/passwd">'),
            original.replace('<!DOCTYPE nmaprun>', '<!DOCTYPE nmaprun [<!ENTITY x SYSTEM "file:///etc/passwd">]>'),
            original.replace('start="100"', 'start="999"'),
            "<nmaprun>",
            "x" * 65537,
        ]
        for value in mismatches:
            with self.subTest(value=value[:100]):
                self.before.write_text(value, encoding="utf-8")
                with contextlib.redirect_stderr(io.StringIO()):
                    self.assertEqual(main([str(self.before), str(self.after)]), 2)

    def test_file_not_found_and_nonregular(self):
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(main([str(self.before.parent / "missing"), str(self.after)]), 2)
            self.assertEqual(main([str(self.before.parent), str(self.after)]), 2)


if __name__ == "__main__":
    unittest.main()
