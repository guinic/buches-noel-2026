// Charge apps-script/Code.gs dans un contexte isolé pour tester ses fonctions pures.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const chemin = fileURLToPath(new URL('../apps-script/Code.gs', import.meta.url));

export function chargerCodeGs() {
  const contexte = vm.createContext({ console });
  vm.runInContext(readFileSync(chemin, 'utf8'), contexte, { filename: 'Code.gs' });
  return contexte;
}
