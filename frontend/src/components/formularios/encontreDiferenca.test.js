import { describe, expect, it } from "vitest";
import {
  criarRascunho,
  deQuestao,
  paraPayload,
  validar,
} from "./encontreDiferenca";

function preenchido() {
  const rascunho = criarRascunho();
  rascunho.enunciado = "Qual molécula é um álcool?";
  rascunho.moleculas[0].imagem = { id: "etanol" };
  rascunho.moleculas[1].imagem = { id: "propanona" };
  rascunho.correta = "M1";
  return rascunho;
}

describe("formulário de encontre a diferença", () => {
  it("rascunho novo tem quatro caixas vazias", () => {
    expect(criarRascunho().moleculas).toEqual([
      { id: "M1", imagem: null },
      { id: "M2", imagem: null },
      { id: "M3", imagem: null },
      { id: "M4", imagem: null },
    ]);
  });

  it("aponta enunciado, imagens e resposta faltando", () => {
    expect(Object.keys(validar(criarRascunho())).sort()).toEqual([
      "payload.correct_molecule_id",
      "payload.molecules.0.asset_id",
      "payload.molecules.1.asset_id",
      "statement",
    ]);
  });

  it("monta o payload sem criterion em questão nova", () => {
    const rascunho = preenchido();
    expect(validar(rascunho)).toEqual({});
    expect(paraPayload(rascunho)).toEqual({
      molecules: [
        { id: "M1", asset_id: "etanol" },
        { id: "M2", asset_id: "propanona" },
      ],
      correct_molecule_id: "M1",
    });
  });

  it("salva a quarta molécula como correta com a terceira caixa vazia", () => {
    const rascunho = preenchido();
    rascunho.moleculas[3].imagem = { id: "metanol" };
    rascunho.correta = "M4";

    expect(validar(rascunho)).toEqual({});
    expect(paraPayload(rascunho).molecules.map(({ id }) => id)).toEqual(["M1", "M2", "M4"]);
    expect(paraPayload(rascunho).correct_molecule_id).toBe("M4");
  });

  it("preserva o criterion de uma questão antiga na edição", () => {
    const questao = {
      statement: "Qual é o álcool?",
      payload: {
        molecules: [
          { id: "M1", asset_id: "etanol" },
          { id: "M2", asset_id: "propanona" },
        ],
        criterion: "Possui hidroxila",
        correct_molecule_id: "M2",
      },
      assets: { etanol: { id: "etanol" }, propanona: { id: "propanona" } },
    };
    const rascunho = deQuestao(questao);
    expect(rascunho.moleculas.slice(2)).toEqual([
      { id: "M3", imagem: null },
      { id: "M4", imagem: null },
    ]);
    expect(rascunho.correta).toBe("M2");
    expect(paraPayload(rascunho)).toEqual(questao.payload);
  });

  it.each([
    { ids: ["M1", "M4", "X"] },
    { ids: ["X", "M3", "M4", "M1"] },
  ])(
    "preserva as moléculas e o gabarito ao editar as opções $ids",
    ({ ids }) => {
      const molecules = ids.map((id) => ({ id, asset_id: `asset-${id}` }));
      const questao = {
        statement: "Qual estrutura é um álcool?",
        payload: { molecules, correct_molecule_id: ids.at(-1) },
        assets: Object.fromEntries(molecules.map(({ asset_id }) => [asset_id, { id: asset_id }])),
      };

      const rascunho = deQuestao(questao);
      expect(new Set(rascunho.moleculas.map(({ id }) => id)).size).toBe(4);
      expect(validar(rascunho)).toEqual({});
      expect(paraPayload(rascunho)).toEqual(questao.payload);
    },
  );
});
