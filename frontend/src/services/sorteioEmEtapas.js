const INTERVALOS = [350, 350, 420, 490, 580, 680, 780];

export function sortearEmEtapas(indiceFinal, destacar, concluir, intervalos = INTERVALOS) {
  let passo = 0;
  let timer;

  function avancar() {
    if (passo === intervalos.length) {
      concluir();
      return;
    }
    destacar(indiceFinal - intervalos.length + passo);
    timer = window.setTimeout(avancar, intervalos[passo]);
    passo++;
  }

  avancar();
  return () => window.clearTimeout(timer);
}
