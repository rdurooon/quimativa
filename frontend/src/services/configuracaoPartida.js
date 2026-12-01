export const DIFICULDADES = [
  { value: 1, name: 'Fácil' },
  { value: 2, name: 'Médio' },
  { value: 3, name: 'Difícil' },
];

// Distribuição desejada ao longo da partida, na ordem de DIFICULDADES.
export const DISTRIBUICOES_DIFICULDADE = {
  1: [60, 30, 10],
  2: [25, 50, 25],
  3: [15, 40, 45],
};

export const PERSONALIZADO = 'personalizado';

export const PADRAO = Object.freeze({
  dificuldade: 2,
  tempo: 20,
  reduzirTempo: false,
  vidas: 3,
  desafioSupremo: true,
  acertosDesafio: 10,
  ordemAleatoria: false,
  repetirQuestoes: false,
});

export const PREDEFINICOES = Object.freeze({
  padrao: PADRAO,
  iniciante: Object.freeze({
    ...PADRAO,
    dificuldade: 1,
    tempo: 30,
    vidas: 5,
    desafioSupremo: false,
    repetirQuestoes: true,
  }),
  desafiador: Object.freeze({
    ...PADRAO,
    dificuldade: 3,
    tempo: 15,
    reduzirTempo: true,
    vidas: 1,
    acertosDesafio: 5,
    ordemAleatoria: true,
  }),
});
