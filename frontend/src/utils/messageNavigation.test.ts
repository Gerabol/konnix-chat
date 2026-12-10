import { strict as assert } from 'node:assert'
import { it } from 'node:test'
import { shouldLoadPreviousOnScroll } from './messageNavigation.ts'

it('não pagina ao posicionar um resultado antigo da busca ou dos favoritos', () => {
  assert.equal(shouldLoadPreviousOnScroll('mensagem-antiga', 0, 100), false)
})

it('retoma a paginação após a interação do usuário perto do início', () => {
  assert.equal(shouldLoadPreviousOnScroll(null, 0, 100), true)
  assert.equal(shouldLoadPreviousOnScroll(null, 101, 100), false)
})
