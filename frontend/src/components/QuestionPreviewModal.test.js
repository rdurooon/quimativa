import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import pacote from '../../../backend/questoes/dados/pacote_base.json';
import QuestionPreviewModal from './QuestionPreviewModal.vue';

const svg = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg"><g id="grupo"/></svg>')}`;

describe('prévia de questões do histórico', () => {
  let wrapper;
  afterEach(() => wrapper?.unmount());

  it.each([
    ['card_association', 'cards', 'correct_pair'],
    ['find_difference', 'molecules', 'correct_molecule_id', 2],
    ['find_difference', 'molecules', 'correct_molecule_id', 3],
    ['find_difference', 'molecules', 'correct_molecule_id', 4],
    ['identification', 'alternatives', 'correct_alternative_id'],
    ['molecular_analysis', 'alternatives', 'correct_alternative_id'],
    ['function_molecule', 'cards', 'correct_card_id'],
    ['function_order', 'molecules', 'correct_order'],
  ])('reproduz o payload oficial de %s na ordem apresentada', (tipo, campo, chave, quantidade) => {
    const questao = pacote.questions.find((q) => q.minigame_type === tipo && q.explanation
      && (quantidade === undefined || q.payload[campo].length === quantidade));
    const payload = structuredClone(questao.payload);
    if (payload.highlight) payload.highlight.region_id = 'grupo';
    const opcoes = payload[campo];
    const ordem = opcoes.map(({ id }) => id).reverse();
    const certas = [payload[chave]].flat();
    const marcadas = [ordem[0]];
    const ids = [payload.molecule_asset_id, ...opcoes.map((o) => o.asset_id)].filter(Boolean);
    const assets = Object.fromEntries(ids.map((id) => [id, { data_uri: svg }]));

    wrapper = mount(QuestionPreviewModal, { props: {
      open: true, questao: { ...questao, payload, assets, option_order: ordem }, resposta: marcadas,
    } });
    expect(document.querySelector('.previa-enunciado').textContent).toBe(questao.statement);
    expect(document.querySelector('.previa-justificativa').textContent).toContain(questao.explanation);
    expect(document.querySelector('.previa-opcoes').classList.contains('previa-opcoes-tres'))
      .toBe(tipo === 'find_difference' && quantidade === 3);
    const cartas = [...document.querySelectorAll('.previa-opcao')];
    expect(cartas).toHaveLength(opcoes.length);
    ordem.forEach((id, indice) => {
      const opcao = opcoes.find((o) => o.id === id);
      const carta = cartas[indice];
      expect(carta.classList.contains('previa-opcao-correta')).toBe(certas.includes(id));
      if (opcao.asset_id) expect(carta.querySelector('img').getAttribute('src')).toBe(svg);
      if (opcao.content || opcao.label) expect(carta.textContent).toContain(opcao.content ?? opcao.label);
      if (tipo === 'function_order') expect(carta.querySelector('strong').textContent).toBe(`${certas.indexOf(id) + 1}º`);
    });
    expect(cartas[0].querySelector('.previa-selo-equipe')).not.toBeNull();
    if (payload.highlight) {
      const imagem = document.querySelector('.previa-molecula').getAttribute('src');
      expect(atob(imagem.split(',')[1])).toContain('[id="grupo"]');
    }
  });

  it('renderiza associação local só com texto e sem imagem ou justificativa', () => {
    wrapper = mount(QuestionPreviewModal, { props: { open: true, questao: {
      statement: 'Associe as funções', difficulty: 1, source_type: 'local',
      payload: { cards: [
        { id: 'A', content: 'Álcool', supplementary_text: 'Função' }, { id: 'B', content: 'Hidroxila' },
        { id: 'C', content: 'Cadeia' }, { id: 'D', content: 'Cetona' },
      ], correct_pair: ['A', 'B'] },
    } } });
    expect(document.querySelectorAll('.previa-opcao-correta')).toHaveLength(2);
    expect(document.querySelector('.previa-opcao small').textContent).toBe('Função');
    expect(document.querySelector('.previa-opcoes img')).toBeNull();
    expect(document.querySelector('.previa-justificativa')).toBeNull();
  });

  it('aceita o formato antigo de Qual molécula e sinaliza uma imagem que se perdeu', () => {
    wrapper = mount(QuestionPreviewModal, { props: { open: true, questao: {
      statement: 'Identifique a estrutura', difficulty: 2,
      payload: { molecules: [{ id: 'A', asset_id: 'x' }, { id: 'B', asset_id: 'apagado' }],
        correct_molecule_id: 'B' },
      assets: { x: { data_uri: svg } },
    } } });
    expect(document.querySelector('.previa-opcao-correta').textContent).toContain('Imagem indisponível');
    expect(document.querySelector('.previa-opcoes img').getAttribute('src')).toBe(svg);
  });
});
