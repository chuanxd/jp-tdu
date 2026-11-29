import { loadLocalScript } from '../handbook/law-data.js';

const dataFiles = ['rules.js', 'regional-rules.js', 'national-material.js'];
for (const file of dataFiles) {
  await loadLocalScript(file);
}
await import('./audit.js');
