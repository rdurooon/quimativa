import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import TutorialSpotlight from './TutorialSpotlight.vue';

it('acompanha o tamanho do alvo durante a transição de hover e ao voltar ao tamanho normal', async () => {
  const quadros = [];
  const animacao = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    quadros.push(callback);
    return quadros.length;
  });
  const alvo = document.createElement('button');
  const retangulo = vi.spyOn(alvo, 'getBoundingClientRect');
  retangulo.mockReturnValue({ left: 50, top: 50, right: 250, bottom: 150 });
  const wrapper = mount(TutorialSpotlight, { props: { alvo, titulo: 'Partida rápida', progresso: 30 } });

  function transicao(tipo) {
    alvo.dispatchEvent(Object.assign(new Event(tipo), { propertyName: 'transform' }));
  }

  try {
    const camada = wrapper.get('.tutorial-camada').element;
    Object.defineProperties(camada, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    vi.spyOn(camada, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 800, height: 600 });
    const { style } = wrapper.get('.tutorial-sombra').element;
    await flushPromises();
    window.dispatchEvent(new Event('resize'));
    expect(style.width).toBe('208px');
    expect(style.borderRadius).toBe('12px');

    transicao('transitionrun');
    retangulo.mockReturnValue({ left: 47, top: 48, right: 253, bottom: 152 });
    quadros.shift()();
    expect(style.width).toBe('214px');

    retangulo.mockReturnValue({ left: 44, top: 47, right: 256, bottom: 153 });
    transicao('transitionend');
    quadros.shift()();
    expect(style.width).toBe('220px');
    expect(quadros).toHaveLength(0);

    alvo.dispatchEvent(new Event('pointerleave'));
    retangulo.mockReturnValue({ left: 50, top: 50, right: 250, bottom: 150 });
    quadros.shift()();
    expect(style.width).toBe('208px');
  } finally {
    wrapper.unmount();
    animacao.mockRestore();
  }
});

it('reposiciona ao rolar o alvo sem recalcular ao rolar o conteúdo do popup', async () => {
  const tela = document.createElement('div');
  const alvo = document.createElement('div');
  tela.append(alvo);
  document.body.append(tela);
  const wrapper = mount(TutorialSpotlight, {
    attachTo: tela,
    props: { alvo, titulo: 'Sorteio de minigames', progresso: 100, largo: true },
  });
  try {
    await flushPromises();
    const medir = vi.spyOn(wrapper.get('.tutorial-camada').element, 'getBoundingClientRect');
    const corpo = wrapper.get('.tutorial-conteudo').element;
    corpo.scrollTop = 48;
    corpo.dispatchEvent(new Event('scroll'));
    expect(medir).not.toHaveBeenCalled();
    expect(corpo.scrollTop).toBe(48);

    tela.dispatchEvent(new Event('scroll'));
    expect(medir).toHaveBeenCalledTimes(1);
  } finally {
    wrapper.unmount();
    tela.remove();
  }
});
