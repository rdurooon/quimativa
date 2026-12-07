// Encontre a diferença: duas moléculas obrigatórias, duas opcionais e uma correta.
// O enunciado (statement) é o critério; criterion só existe em payloads antigos e é preservado na edição.

export const MIN_MOLECULAS = 2;
const IDS = ["M1", "M2", "M3", "M4"];

export function criarRascunho() {
  return {
    enunciado: "",
    moleculas: IDS.map((id) => ({ id, imagem: null })),
    correta: null,
    criterio: null,
  };
}

export function validar(rascunho) {
  const erros = {};
  if (!rascunho.enunciado.trim()) erros.statement = "Escreva o enunciado.";
  rascunho.moleculas.forEach((molecula, indice) => {
    if (indice < MIN_MOLECULAS && !molecula.imagem)
      erros[`payload.molecules.${indice}.asset_id`] = "Escolha a imagem.";
  });
  if (!rascunho.moleculas.some(({ id, imagem }) => imagem && id === rascunho.correta))
    erros["payload.correct_molecule_id"] = "Marque a molécula correta.";
  return erros;
}

export function paraPayload(rascunho) {
  const payload = {
    molecules: rascunho.moleculas
      .filter(({ imagem }) => imagem)
      .map(({ id, imagem }) => ({ id, asset_id: imagem.id })),
    correct_molecule_id: rascunho.correta,
  };
  if (rascunho.criterio) payload.criterion = rascunho.criterio;
  return payload;
}

export function deQuestao(questao) {
  const payload = questao.payload;
  const moleculas = payload.molecules.map(({ id, asset_id: assetId }) => ({
    id,
    imagem: questao.assets?.[assetId] ?? null,
  }));
  const idsLivres = IDS.filter((id) => !moleculas.some((molecula) => molecula.id === id));
  const caixasVazias = idsLivres.slice(0, IDS.length - moleculas.length);
  return {
    enunciado: questao.statement,
    moleculas: [...moleculas, ...caixasVazias.map((id) => ({ id, imagem: null }))],
    correta: payload.correct_molecule_id,
    criterio: payload.criterion ?? null,
  };
}
