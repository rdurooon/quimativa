import { reactive, readonly, ref, watchEffect } from 'vue';
import { callDesktop, isDesktopAvailable } from './desktop';

const PADRAO = Object.freeze({
  volume: 100,
  somCronometro: true,
  somNavegacao: true,
  somSorteio: true,
  somRespostas: true,
  somAbertura: true,
  somResultados: true,
  janela: 'lembrar',
  movimento: 'sistema',
  pularAbertura: false,
  justificativa: 'automatica',
  tamanhoPartida: 'padrao',
  altoContraste: false,
});

const CHAVE = 'quimativa.preferencias';
const CHAVE_DESKTOP = 'quimativa.desktop';
const estado = reactive({ ...PADRAO });
export const preferencias = readonly(estado);
export const erroPreferencias = ref('');
let falhaAoCarregar = false;
let desktop = false;
let pendente;
let salvamento;

const consultaMovimento = '(prefers-reduced-motion: reduce)';

export function reduzirMovimento() {
  if (estado.movimento !== 'sistema') return estado.movimento === 'reduzido';
  return window.matchMedia(consultaMovimento).matches;
}

export async function iniciarPreferencias() {
  const consulta = window.matchMedia(consultaMovimento);
  const aplicarMovimento = () => {
    document.documentElement.dataset.movimento = reduzirMovimento() ? 'reduzido' : 'completo';
  };
  consulta.addEventListener('change', aplicarMovimento);
  watchEffect(() => {
    aplicarMovimento();
    document.documentElement.dataset.contraste = estado.altoContraste ? 'alto' : 'padrao';
    document.documentElement.dataset.tamanhoPartida = estado.tamanhoPartida;
  }, { flush: 'sync' });

  desktop = Boolean(window.pywebview) || /^#\/?\?desktop=1$/.test(window.location.hash);
  window.addEventListener('pywebviewready', () => { desktop = true; }, { once: true });
  try {
    desktop ||= sessionStorage.getItem(CHAVE_DESKTOP) === '1';
    if (desktop) sessionStorage.setItem(CHAVE_DESKTOP, '1');
  } catch {
    // A bridge segue disponível mesmo quando o armazenamento web está bloqueado.
  }

  await carregarPreferencias();
}

async function carregarPreferencias() {
  let limite;
  try {
    const dados = desktop || isDesktopAvailable()
      ? await Promise.race([
        callDesktop('preferencias_ler'),
        new Promise((_, rejeitar) => {
          limite = window.setTimeout(() => rejeitar(new Error('A leitura das preferências excedeu o tempo limite.')), 6500);
        }),
      ])
      : JSON.parse(localStorage.getItem(CHAVE));
    Object.assign(estado, PADRAO, dados);
    falhaAoCarregar = false;
    erroPreferencias.value = '';
  } catch {
    falhaAoCarregar = true;
    erroPreferencias.value = 'Não foi possível carregar as preferências salvas.';
  } finally {
    window.clearTimeout(limite);
  }
}

export function atualizarPreferencia(chave, valor) {
  estado[chave] = valor;
  void salvarPreferencias();
}

export function restaurarPreferencias() {
  Object.assign(estado, PADRAO);
  void salvarPreferencias();
}

export function tentarSalvarOuCarregarPreferencias() {
  return falhaAoCarregar ? carregarPreferencias() : salvarPreferencias();
}

function salvarPreferencias() {
  pendente = { ...estado };
  salvamento ??= gravarPreferencias().finally(() => {
    salvamento = undefined;
    if (pendente && !erroPreferencias.value) return salvarPreferencias();
  });
  return salvamento;
}

export function aguardarSalvamentoPreferencias() {
  return salvamento;
}

async function gravarPreferencias() {
  try {
    while (pendente) {
      const dados = pendente;
      pendente = undefined;
      if (desktop || isDesktopAvailable()) await callDesktop('preferencias_salvar', dados);
      else localStorage.setItem(CHAVE, JSON.stringify(dados));
      falhaAoCarregar = false;
      erroPreferencias.value = '';
    }
  } catch {
    falhaAoCarregar = false;
    erroPreferencias.value = 'Não foi possível salvar as preferências.';
  }
}
