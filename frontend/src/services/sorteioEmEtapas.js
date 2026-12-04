const INTERVALOS = [350, 350, 420, 490, 580, 680, 780];

export function sortearEmEtapas(indiceFinal, destacar, concluir) {
  let passo = 0;
  let timer;

  function avancar() {
    if (passo === INTERVALOS.length) {
      concluir();
      return;
    }
    destacar(indiceFinal - INTERVALOS.length + passo);
    timer = window.setTimeout(avancar, INTERVALOS[passo]);
    passo++;
  }

  avancar();
  return () => window.clearTimeout(timer);
}
