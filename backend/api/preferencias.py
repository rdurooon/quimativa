"""Preferências locais compartilhadas entre o frontend e a inicialização nativa."""

import json

from backend.database.conexao import sessao
from backend.database.metadados import definir_metadado, obter_metadado

CHAVE_PREFERENCIAS = "user_preferences"
PADRAO = {
    "volume": 100,
    "somCronometro": True,
    "somNavegacao": True,
    "somSorteio": True,
    "somRespostas": True,
    "somAbertura": True,
    "somResultados": True,
    "janela": "lembrar",
    "movimento": "sistema",
    "pularAbertura": False,
    "justificativa": "automatica",
    "tamanhoPartida": "padrao",
    "altoContraste": False,
}
OPCOES = {
    "janela": ("lembrar", "janela", "tela-cheia"),
    "movimento": ("sistema", "reduzido", "completo"),
    "justificativa": ("automatica", "manual"),
    "tamanhoPartida": ("padrao", "maior", "grande"),
}


def normalizar_preferencias(dados):
    normalizadas = PADRAO.copy()
    if not isinstance(dados, dict):
        return normalizadas
    for chave, padrao in PADRAO.items():
        valor = dados.get(chave)
        if type(valor) is not type(padrao):
            continue
        if chave in OPCOES and valor not in OPCOES[chave]:
            continue
        normalizadas[chave] = max(0, min(valor, 100)) if chave == "volume" else valor
    return normalizadas


def ler_preferencias():
    with sessao() as banco:
        salvo = obter_metadado(banco, CHAVE_PREFERENCIAS, "{}")
    try:
        return normalizar_preferencias(json.loads(salvo))
    except (ValueError, TypeError):
        return PADRAO.copy()


class PreferenciasAPI:
    def preferencias_ler(self):
        return ler_preferencias()

    def preferencias_salvar(self, dados):
        preferencias = normalizar_preferencias(dados)
        with sessao() as banco:
            definir_metadado(banco, CHAVE_PREFERENCIAS, json.dumps(preferencias))
