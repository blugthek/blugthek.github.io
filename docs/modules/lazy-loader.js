(() => {
  const scripts = new Map();

  globalThis.loadScript = function loadScript(path) {
    const url = new URL(path, document.baseURI).href;
    if (scripts.has(url)) {
      return scripts.get(url);
    }

    const script = document.createElement('script');
    script.src = url;

    const loaded = new Promise((resolve, reject) => {
      script.addEventListener('load', () => resolve(), { once: true });
      script.addEventListener('error', () => {
        scripts.delete(url);
        script.remove();
        reject(new Error(`Could not load ${url}`));
      }, { once: true });
    });

    scripts.set(url, loaded);
    document.head.append(script);
    return loaded;
  };
})();
