import { callDesktop } from "./desktop";

export class ErroBridge extends Error {
  constructor(erro) {
    super(erro?.mensagem ?? "Não foi possível concluir a operação.");
    this.name = "ErroBridge";
    this.codigo = erro?.codigo ?? "erro_interno";
    this.detalhes = Array.isArray(erro?.detalhes) ? erro.detalhes : [];
  }
}

export async function chamar(metodo, ...args) {
  let resposta;
  try {
    resposta = await callDesktop(metodo, ...args);
  } catch (falha) {
    throw new ErroBridge({
      codigo: "bridge_indisponivel",
      mensagem: falha.message,
    });
  }
  if (!resposta?.ok) throw new ErroBridge(resposta?.erro);
  return resposta.dados;
}
