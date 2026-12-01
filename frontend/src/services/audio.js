import { callDesktop } from './desktop';

const arquivos = import.meta.glob('../assets/sons/*.{wav,ogg}', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

const efeitos = [
  'pergunta-pronta',
  'aviso-tempo',
  'tempo-esgotado',
  'resposta-acerto',
  'resposta-erro',
  'equipe-revelada',
  'minigame-revelado',
  'roleta-equipe',
  'roleta-minigame',
  'clique',
  'selecao-parcial',
  'abertura-colisao',
  'abertura-giro',
  'resultado-final',
];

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
    for (const efeito of efeitos) {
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
  if (typeof window.pywebview?.api?.tocar_som_abertura === 'function') {
    void callDesktop('tocar_som_abertura', efeito)
      .then((reproduzido) => { if (!reproduzido) tocar(efeito); })
      .catch(() => tocar(efeito));
    return;
  }
  tocar(efeito);
}

export function tocar(efeito, ganho = 1) {
  const buffer = buffers.get(efeito);
  if (!buffer || contexto?.state !== 'running') return;

  const fonte = contexto.createBufferSource();
  const nivel = contexto.createGain();
  fonte.buffer = buffer;
  nivel.gain.value = ganho;
  fonte.connect(nivel).connect(contexto.destination);
  fonte.onended = () => {
    fonte.disconnect();
    nivel.disconnect();
  };
  fonte.start();
  return () => fonte.stop();
}

