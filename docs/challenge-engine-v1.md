# Challenge Engine v1

Public practice questions based on PT-001 and PT-002. Each mission contains three practical questions on BLACKBOX and three defensive evidence questions on CyberTrace. The public question model is identical across repositories; the answer key is shipped to browsers intentionally for local learning, not a trusted exam.

Each question accepts a bounded text answer, normalizes surrounding whitespace, case and Arabic/Persian digits, allows two sequential hints, records attempts, locks solved questions and explains the correct reasoning. Blank or oversized inputs do not count as attempts. The question bank and result state are separate from the existing case scoring and account state. Answers are held in memory only; no persistence, cloud calls, XP, receipts or credentials are created. Changing the BLACKBOX lab resets its practice questions. CyberTrace remounts the question panels on owner scope changes. Reset is explicit within each panel.

Review both CI runs, mobile/desktop behavior, matching question definitions, and production links before release. Next step: a separate authoritative server evaluation architecture with private answers and transactional award ledger; this version must never issue verified credentials.
