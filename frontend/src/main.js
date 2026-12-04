import { createApp, nextTick } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router, { prepararRotaInicial } from './router';
import { carregarAudio } from './services/audio';
import { iniciarPreferencias, preferencias } from './services/preferencias';
import { initializeTransition } from './services/transition';
import './styles/variables.css';
import './styles/global.css';
import './styles/animations.css';
import './styles/placeholders.css';
import './styles/popup.css';
import '../css/transicao.css';

async function iniciar() {
  carregarAudio();
  await iniciarPreferencias();
  const revelarMenu = await prepararRotaInicial(preferencias.pularAbertura);
  createApp(App).use(createPinia()).use(router).mount('#app');
  await router.isReady();
  await nextTick();
  document.getElementById('estado-inicial')?.remove();
  if (revelarMenu) void initializeTransition().reveal();
}

iniciar().catch((erro) => {
  console.error('Falha ao iniciar o Quimativa', erro);
  document.getElementById('inicio-falhou')?.removeAttribute('hidden');
});
