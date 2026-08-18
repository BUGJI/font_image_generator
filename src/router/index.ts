import { createRouter, createWebHashHistory } from 'vue-router'
import Splitter from '@/views/Splitter.vue'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'splitter',
      component: Splitter
    }
  ]
})

export default router
