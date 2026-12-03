"""Cópias de questões e SVGs usadas na reprodução histórica dos turnos."""
import base64
import logging

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert

from backend.database.models import MatchSnapshotAsset, Question
from backend.questoes.assets import ler_svg, serializar_asset
from backend.questoes.erros import AssetIndisponivel, DadosInvalidos, traduzir_erros
from backend.questoes.repositorio import buscar_assets
from backend.questoes.schemas import validar_payload
from backend.questoes.svg import SvgValidado, validar_svg

log = logging.getLogger(__name__)
PREFIXO_SVG = 'data:image/svg+xml;base64,'


def _data_uri(conteudo: bytes) -> str:
    return PREFIXO_SVG + base64.b64encode(conteudo).decode('ascii')


def _guardar_svg(s, partida_id: str, svg: SvgValidado) -> None:
    s.execute(insert(MatchSnapshotAsset).values(
        match_id=partida_id, checksum=svg.checksum, content=svg.conteudo,
    ).on_conflict_do_nothing(index_elements=['match_id', 'checksum']))


def _referencia(asset_id: str, nome: str, svg: SvgValidado) -> dict:
    return {'id': asset_id, 'name': nome, 'checksum': svg.checksum, 'region_ids': sorted(svg.ids)}


def foto_enviada(s, partida_id: str, turno) -> tuple[dict, dict]:
    questao = turno.question
    try:
        validado = validar_payload(turno.minigame_type, questao.payload)
    except ValidationError as erro:
        raise DadosInvalidos(traduzir_erros(erro, 'turno.question.payload')) from None

    identificadores = validado.assets_referenciados()
    if identificadores != questao.assets.keys():
        raise DadosInvalidos([{'campo': 'turno.question.assets',
                               'mensagem': 'Envie os SVGs usados pelo payload da questão'}])

    referencias = {}
    regioes = validado.regioes_referenciadas()
    for asset_id, asset in questao.assets.items():
        try:
            if not asset.data_uri.startswith(PREFIXO_SVG):
                raise ValueError('Formato de imagem inválido')
            svg = validar_svg(base64.b64decode(asset.data_uri[len(PREFIXO_SVG):], validate=True))
            if not regioes.get(asset_id, set()) <= svg.ids:
                raise ValueError('A região destacada não está no SVG')
        except ValueError as erro:
            raise DadosInvalidos([{'campo': f'turno.question.assets.{asset_id}',
                                   'mensagem': str(erro)}]) from None
        _guardar_svg(s, partida_id, svg)
        referencias[asset_id] = _referencia(asset_id, asset.name, svg)

    foto = questao.model_dump(mode='json', exclude={'assets'})
    foto.update(id=turno.question_id, minigame_type=turno.minigame_type.value,
                option_order=turno.option_order, asset_refs=referencias)
    return foto, validado.model_dump(mode='json', exclude_none=True)


def foto_da_questao(s, partida_id: str, q: Question) -> dict:
    """Fluxo legado: a versão disponível no banco quando o resumo chega."""
    referencias = {}
    for link in q.asset_links:
        try:
            svg = ler_svg(link.asset)
        except AssetIndisponivel:
            log.warning('Imagem indisponível na gravação do resumo legado: %s', link.asset_id)
            continue
        _guardar_svg(s, partida_id, svg)
        referencias[link.asset_id] = _referencia(link.asset_id, link.asset.name, svg)
    return {
        'id': q.id,
        'statement': q.statement,
        'explanation': q.explanation,
        'minigame_type': q.minigame_type,
        'difficulty': q.difficulty,
        'source_type': q.source_type,
        'package': q.package.name if q.package else None,
        'payload': q.payload,
        'asset_refs': referencias,
    }


def _assets_antigos(s, foto: dict) -> dict:
    payload = foto.get('payload') or {}
    ids = {payload.get('molecule_asset_id')}
    for campo in ('alternatives', 'cards', 'molecules'):
        ids.update(opcao.get('asset_id') for opcao in payload.get(campo) or [])
    imagens = {}
    for asset_id, asset in buscar_assets(s, ids - {None}).items():
        try:
            imagens[asset_id] = serializar_asset(asset, com_conteudo=True)
        except AssetIndisponivel:
            log.warning('Imagem indisponível no histórico antigo: %s', asset_id)
    return imagens


def completar_foto(s, partida_id: str, foto: dict) -> dict:
    if 'asset_refs' not in foto:
        return {**foto, 'assets': _assets_antigos(s, foto)}

    referencias = foto['asset_refs']
    checksums = {ref['checksum'] for ref in referencias.values()}
    dados = dict(s.execute(
        select(MatchSnapshotAsset.checksum, MatchSnapshotAsset.content)
        .where(MatchSnapshotAsset.match_id == partida_id, MatchSnapshotAsset.checksum.in_(checksums))
    ).all()) if checksums else {}
    imagens = {
        asset_id: {**ref, 'data_uri': _data_uri(dados[ref['checksum']])}
        for asset_id, ref in referencias.items() if ref['checksum'] in dados
    }
    return {**foto_sem_assets(foto), 'assets': imagens}


def foto_sem_assets(foto: dict | None) -> dict | None:
    return {chave: valor for chave, valor in foto.items() if chave != 'asset_refs'} if foto else None
