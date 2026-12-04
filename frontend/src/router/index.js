import { createRouter, createWebHashHistory } from 'vue-router';
import IntroView from '../views/IntroView.vue';
import MenuView from '../views/MenuView.vue';
import GameView from '../views/GameView.vue';
import QuickGameView from '../views/QuickGameView.vue';

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: IntroView },
    { path: '/menu', component: MenuView },
    { path: '/game', component: GameView },
    { path: '/game/quick', component: QuickGameView },
    { path: '/game/teams', component: QuickGameView, props: { configurada: true } },
  ],
});

export async function prepararRotaInicial(pularAbertura) {
  const destino = router.resolve(router.options.history.location);
  if (destino.path !== '/') return false;
  if (pularAbertura) {
    await router.replace('/menu');
    return true;
  }
  if (destino.query.desktop) await router.replace('/');
  return false;
}

export default router;
