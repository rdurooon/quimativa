import { afterEach, expect, it, vi } from 'vitest';
import { compileStyle, parse } from 'vue/compiler-sfc';
import estilosDaQuestao from '../components/MatchQuestion.vue?raw';

afterEach(() => {
  vi.useRealTimers();
  delete window.pywebview;
  window.history.replaceState(null, '', '/');
  sessionStorage.clear();
  localStorage.clear();
});

it('scopes reduced-motion visibility to the confetti instead of the page root', () => {
  const filename = 'MatchQuestion.vue';
  const { descriptor } = parse(estilosDaQuestao, { filename });
  const { code, errors } = compileStyle({
    filename, id: 'data-v-teste', scoped: true, source: descriptor.styles[0].content,
  });
  expect(errors).toEqual([]);
  expect(code).toContain(':root[data-movimento="reduzido"] .questao-confetes[data-v-teste]');
  expect(code).not.toMatch(/:root\[data-movimento="reduzido"\]\s*[{,]/);
});

it('unblocks startup when the native preferences call never replies', async () => {
  vi.resetModules();
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/home.html#?desktop=1');
  window.pywebview = { api: { preferencias_ler: () => new Promise(() => {}) } };
  const servico = await import('./preferencias');
  const inicio = servico.iniciarPreferencias();
  await vi.advanceTimersByTimeAsync(6500);
  await inicio;
  expect(servico.preferencias.volume).toBe(100);
  expect(servico.erroPreferencias.value).toBe('Não foi possível carregar as preferências salvas.');
});

it('waits for the native bridge and reads the saved preferences after a new startup', async () => {
  let banco = { volume: 70, somSorteio: true };
  const ler = vi.fn(async () => banco);
  const salvar = vi.fn(async (dados) => { banco = dados; });
  window.history.replaceState(null, '', '/home.html#?desktop=1');
  localStorage.setItem('quimativa.preferencias', JSON.stringify({ volume: 5 }));
  const primeira = await import('./preferencias');
  const carregando = primeira.iniciarPreferencias();
  expect(ler).not.toHaveBeenCalled();
  window.pywebview = { api: { preferencias_ler: ler, preferencias_salvar: salvar } };
  window.dispatchEvent(new Event('pywebviewready'));
  await carregando;
  expect(primeira.preferencias.volume).toBe(70);
  primeira.atualizarPreferencia('volume', 35);
  primeira.atualizarPreferencia('somSorteio', false);
  await primeira.aguardarSalvamentoPreferencias();
  expect(salvar).toHaveBeenLastCalledWith(expect.objectContaining({ volume: 35, somSorteio: false }));

  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/home.html#/?desktop=1');
  const segunda = await import('./preferencias');
  await segunda.iniciarPreferencias();
  expect(segunda.preferencias).toMatchObject({ volume: 35, somSorteio: false });
});
