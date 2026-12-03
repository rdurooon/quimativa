"""Formato dos dados que a tela envia ao iniciar e ao encerrar uma partida."""
from typing import Annotated, Any

from uuid import UUID

from pydantic import ConfigDict, Field, PositiveInt, StringConstraints, model_validator

from backend.partidas.tipos import MatchMode, MatchStatus, TurnResult
from backend.questoes.schemas.base import Esquema, Identificador, TextoCurto, TextoLongo, normalizar, repetidos
from backend.questoes.svg import TAMANHO_MAXIMO
from backend.questoes.tipos import Difficulty, MinigameType, SourceType

NomeEquipe = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
MAX_TURNOS = 1000
Contagem = Annotated[int, Field(ge=0, le=2**31 - 1)]
Pontuacao = Annotated[int, Field(ge=0, le=2**63 - 1)]
Vidas = Annotated[int, Field(ge=0, le=2**31 - 1)]
Tempo = Annotated[int, Field(ge=1, le=3600)]


class ConfiguracaoPartida(Esquema):
    # As chaves históricas em inglês e as chaves usadas pelo Vue continuam aceitas.
    model_config = ConfigDict(extra='allow')

    vidas: Annotated[int, Field(ge=1, le=2**31 - 1)] | None = None
    lives: Annotated[int, Field(ge=1, le=2**31 - 1)] | None = None
    tempo: Tempo | None = None
    time: Tempo | None = None
    extra_time: Tempo | None = None
    dificuldade: Difficulty | None = None
    difficulty: Difficulty | None = None
    reduzirTempo: bool | None = None
    desafioSupremo: bool | None = None
    acertosDesafio: PositiveInt | None = None
    ordemAleatoria: bool | None = None
    repetirQuestoes: bool | None = None


class EquipeInicio(Esquema):
    name: NomeEquipe                                       # ex.: "A"
    members_count: Contagem | None = None  # só a quantidade de alunos


class InicioPartida(Esquema):
    id: UUID | None = None  # mantém o mesmo ID se a confirmação do início se perder
    mode: MatchMode = MatchMode.QUICK
    settings: ConfiguracaoPartida = Field(default_factory=ConfiguracaoPartida)
    teams: Annotated[list[EquipeInicio], Field(min_length=2, max_length=4)]  # na ordem de jogada

    @model_validator(mode='after')
    def _nomes_unicos(self):
        if duplicados := repetidos(normalizar(e.name) for e in self.teams):
            raise ValueError(f'Equipes com o mesmo nome: {", ".join(duplicados)}')
        return self


class EquipeResumo(Esquema):
    name: NomeEquipe
    points: Pontuacao
    lives: Vidas | None = None
    best_streak: Contagem = 0


class TurnoResumo(Esquema):
    round: Annotated[int, Field(ge=1, le=2**31 - 1)]  # rodada, começando em 1
    team: NomeEquipe
    minigame_type: MinigameType
    question_id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=36)] | None = None
    result: TurnResult
    points: Pontuacao = 0
    time_limit: Tempo | None = None  # segundos
    time_spent_ms: Contagem | None = None
    answer: Annotated[list[Identificador], Field(max_length=4)] | Identificador | None = None

    @model_validator(mode='after')
    def _tempos_coerentes(self):
        if self.time_limit is not None and self.time_spent_ms is not None:
            if self.time_spent_ms > self.time_limit * 1000:
                raise ValueError('O tempo gasto não pode ultrapassar o tempo do turno')
        return self


class AssetDaQuestao(Esquema):
    name: TextoCurto
    data_uri: Annotated[str, Field(max_length=26 + 4 * ((TAMANHO_MAXIMO + 2) // 3))]


class PacoteDaQuestao(Esquema):
    id: Identificador
    name: TextoCurto


class QuestaoDoTurno(Esquema):
    statement: TextoLongo
    explanation: TextoLongo | None = None
    difficulty: Difficulty
    source_type: SourceType
    package: PacoteDaQuestao | None = None
    payload: dict[str, Any]
    assets: dict[Identificador, AssetDaQuestao] = Field(max_length=5)


class TurnoIncremental(TurnoResumo):
    turn_number: Annotated[int, Field(ge=1, le=2**31 - 1)]
    time_limit: Tempo
    time_spent_ms: Contagem
    question: QuestaoDoTurno
    option_order: list[Identificador] = Field(min_length=1, max_length=4)
    is_supreme: bool = False


class ResumoPartida(Esquema):
    teams: list[EquipeResumo] = Field(default_factory=list, max_length=4)
    turns: Annotated[list[TurnoResumo], Field(max_length=MAX_TURNOS)] = []
    rounds_played: Contagem | None = None
    winner: NomeEquipe | None = None  # vitória direta (Desafio supremo), independente dos pontos
    turn_count: Contagem | None = None  # encerra usando apenas os turnos já confirmados

    @model_validator(mode='after')
    def _equipes_unicas(self):
        if duplicados := repetidos(normalizar(e.name) for e in self.teams):
            raise ValueError(f'Equipe repetida no resumo: {", ".join(duplicados)}')
        return self

    @model_validator(mode='after')
    def _formato_de_encerramento(self):
        if self.turn_count is not None and self.turns:
            raise ValueError('Não envie turnos completos ao encerrar um histórico incremental')
        return self


class FiltrosPartidas(Esquema):
    status: MatchStatus | None = None
    mode: MatchMode | None = None
    limite: int = Field(default=50, ge=1, le=200)
    deslocamento: int = Field(default=0, ge=0)
