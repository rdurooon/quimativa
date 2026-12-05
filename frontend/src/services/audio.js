import { callDesktop } from './desktop';
import { preferencias } from './preferencias';

const arquivos = import.meta.glob('../assets/sons/*.{wav,ogg}', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

const categorias = {
  'aviso-tempo': 'somCronometro',
  'clique': 'somNavegacao',
  'selecao-parcial': 'somNavegacao',
  'equipe-revelada': 'somSorteio',
  'minigame-revelado': 'somSorteio',
  'roleta-equipe': 'somSorteio',
  'roleta-minigame': 'somSorteio',
  'pergunta-pronta': 'somRespostas',
  'tempo-esgotado': 'somCronometro',
  'resposta-acerto': 'somRespostas',
  'resposta-erro': 'somRespostas',
  'abertura-colisao': 'somResultados',
  'abertura-giro': 'somAbertura',
  'resultado-final': 'somResultados',
};

const buffers = new Map();
const carregamentos = new Map();
let contexto;

async function carregarEfeito(efeito, url) {
  try {
    const resposta = await fetch(url);
    if (!resposta.ok) return;
    const buffer = await contexto.decodeAudioData(await resposta.arrayBuffer());
    buffers.set(efeito, buffer);
  } catch {
    // Uma falha de carregamento deixa apenas este efeito silencioso.
  }
}

export function carregarAudio() {
  if (contexto || !Object.keys(arquivos).length || !window.AudioContext) return;
  try {
    contexto = new window.AudioContext();
    for (const efeito of Object.keys(categorias)) {
      const caminho = `../assets/sons/${efeito}`;
      const url = arquivos[`${caminho}.wav`] ?? arquivos[`${caminho}.ogg`];
      if (url) carregamentos.set(efeito, carregarEfeito(efeito, url));
    }
  } catch {
    // A partida continua quando a reprodução está indisponível.
  }
}

export function prepararAudio() {
  carregarAudio();
  if (contexto?.state === 'suspended') return contexto.resume().catch(() => {});
}

export async function tocarClique() {
  await Promise.all([prepararAudio(), carregamentos.get('clique')]);
  tocar('clique');
}

export function tocarAbertura(efeito) {
  if (!preferencias.somAbertura || !preferencias.volume) return;
  if (typeof window.pywebview?.api?.tocar_som_abertura === 'function') {
    void callDesktop('tocar_som_abertura', efeito, preferencias.volume)
      .then((reproduzido) => { if (!reproduzido) reproduzir(efeito); })
      .catch(() => reproduzir(efeito));
    return;
  }
  reproduzir(efeito);
}

export function tocar(efeito, ganho = 1) {
  if (!preferencias[categorias[efeito]]) return;
  return reproduzir(efeito, ganho);
}

export async function testarSom() {
  await Promise.all([prepararAudio(), carregamentos.get('resposta-acerto')]);
  reproduzir('resposta-acerto');
}

function reproduzir(efeito, ganho = 1) {
  const buffer = buffers.get(efeito);
  if (!preferencias.volume || !buffer || contexto?.state !== 'running') return;

  const fonte = contexto.createBufferSource();
  const nivel = contexto.createGain();
  fonte.buffer = buffer;
  nivel.gain.value = ganho * preferencias.volume / 100;
  fonte.connect(nivel).connect(contexto.destination);
  fonte.onended = () => {
    fonte.disconnect();
    nivel.disconnect();
  };
  fonte.start();
  return () => fonte.stop();
}

