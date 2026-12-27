// Set only the provisional layout before the first paint. app.js remains the
// authoritative route parser (including stage validation and saved progress).
(() => {
  const params = new URLSearchParams(window.location.search);
  const plainHome = !params.has('track') && !params.has('stage')
    && (!params.has('view') || (params.getAll('view').length === 1 && params.get('view') === 'home'))
    && params.get('intro') !== '1';
  document.documentElement.dataset.bbView = plainHome ? 'home' : 'pending';
})();
