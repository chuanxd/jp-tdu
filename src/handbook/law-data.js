const dataDirectory = import.meta.env.DEV ? '../../data/' : '../data/';
const scriptPromises = new Map();

export function loadLocalScript(file) {
  const src = new URL(dataDirectory + file, import.meta.url).href;
  if (!scriptPromises.has(src)) {
    scriptPromises.set(src, new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        scriptPromises.delete(src);
        reject(new Error('無法載入本機教材腳本：' + src));
      };
      document.head.append(script);
    }));
  }
  return scriptPromises.get(src);
}
