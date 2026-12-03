import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { Script } from 'node:vm'

const page = "<!doctype html>\n<html lang=\"ru\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Nashi App Center · демо каталога</title>\n<style>\n*{box-sizing:border-box}body{font:16px/1.5 system-ui,sans-serif;background:#f3f5fa;color:#192437;margin:0}main{max-width:740px;margin:6vh auto;padding:24px}h1{line-height:1.2;margin:.2rem 0}article,form{background:white;border:1px solid #d5dced;border-radius:12px;padding:1.1rem;margin:16px 0}label{display:block;font-weight:600;margin:12px 0}input,textarea,button,select{border-radius:8px;font:inherit;padding:.45rem .7rem}input,textarea,select{display:block;margin-top:5px;border:1px solid #8290a9;width:100%}button{background:#154fbc;border:1px solid #154fbc;color:white;cursor:pointer}button:disabled,select:disabled{opacity:.6;cursor:not-allowed}small{color:#40516d}#status{min-height:1.5em}\n</style><main><small>ПЕСОЧНИЦА · ВЫМЫШЛЕННЫЕ ДАННЫЕ</small><h1>Nashi App Center</h1><p>Выберите приложение, измените его карточку или сделайте её главной. Обновите страницу, чтобы проверить сохранение.</p>\n<article aria-labelledby=\"featured-label\"><small id=\"featured-label\">ГЛАВНАЯ КАРТОЧКА</small><h2 id=\"featured\"></h2><p id=\"featured-description\"></p></article>\n<label>Выбрать приложение<select id=\"cards\" disabled></select></label>\n<form id=\"editor\" aria-label=\"Редактирование карточки\"><input type=\"hidden\" name=\"id\"><label>Название<input name=\"name\" required maxlength=\"80\"></label><label>Описание<textarea name=\"description\" rows=\"3\" required maxlength=\"300\"></textarea></label><div><button name=\"save\" disabled>Сохранить</button> <button name=\"feature\" type=\"button\" disabled>На главную</button></div><p id=\"status\" role=\"status\"></p></form>\n<p><small>Демо работает на локальном мок-сервере, только до его остановки. Telegram, аналитика и реальное хранилище не используются.</small></p></main>\n<script>\nconst cards = document.querySelector('#cards')\nconst form = document.querySelector('#editor')\nconst status = document.querySelector('#status')\nlet pending = false\nlet version = 0\n\nasync function request(path, config) {\n  const response = await fetch('/api' + path, config)\n  if (!response.ok) throw new Error('HTTP ' + response.status)\n  return response.json()\n}\nfunction setPending(value) {\n  pending = value\n  cards.disabled = value\n  form.elements.save.disabled = value\n  form.elements.feature.disabled = value\n}\nasync function load(id) {\n  const ownVersion = ++version\n  const list = await request('/applications')\n  if (ownVersion !== version) return\n  const item = await request('/applications/' + (id || list[0].id))\n  if (ownVersion !== version) return\n  const featured = list.find((card) => card.orderNumber === 1)\n  document.querySelector('#featured').textContent = featured?.name ?? ''\n  document.querySelector('#featured-description').textContent = featured?.description ?? ''\n  cards.replaceChildren(...list.map((card) => new Option(card.name, String(card.id))))\n  cards.value = String(item.id)\n  form.elements.id.value = String(item.id)\n  form.elements.name.value = item.name\n  form.elements.description.value = item.description\n}\nasync function action(work) {\n  if (pending) return\n  status.textContent = ''\n  setPending(true)\n  try {\n    await work()\n    setPending(false)\n  } catch {\n    status.textContent = 'Не удалось обновить данные. Повторите действие или обновите страницу.'\n    setPending(!form.elements.id.value)\n  }\n}\nfunction patch(path, data) {\n  return request(path, {\n    method: 'PATCH',\n    headers: {'Content-Type': 'application/json'},\n    body: JSON.stringify(data)\n  })\n}\ncards.addEventListener('change', () => action(() => load(cards.value)))\nform.addEventListener('submit', (event) => {\n  event.preventDefault()\n  action(async () => {\n    const id = form.elements.id.value\n    await patch('/applications/' + id, {\n      name: form.elements.name.value,\n      description: form.elements.description.value,\n    })\n    await load(id)\n    status.textContent = 'Карточка сохранена.'\n  })\n})\nform.elements.feature.addEventListener('click', () => action(async () => {\n  const id = form.elements.id.value\n  await patch('/applications/' + id + '/order', { orderNumber: 1 })\n  await load(id)\n  status.textContent = 'Карточка на главной.'\n}))\naction(() => load())\n</script></html>"
const initial = [
  { id: 1, name: 'Блокнот', description: 'Короткие заметки без лишних кнопок.', category: 'Инструменты', orderNumber: 1 },
  { id: 2, name: 'Таймер', description: 'Отсчитывает время фокус-сессии.', category: 'Инструменты', orderNumber: 2 },
]
const loopback = '127.0.0.1'

function createDemo() {
  const catalog = structuredClone(initial)
  const respond = (response, status, value) => {
    response.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'})
    response.end(JSON.stringify(value))
  }
  return createServer(async (request, response) => {
    if (!/^127\.0\.0\.1(?::\d+)?$/.test(request.headers.host ?? '')) {
      return respond(response, 403, {error: 'Локальное демо доступно только по адресу 127.0.0.1'})
    }
    const pathname = (request.url ?? '').split('?')[0]
    const method = request.method
    if (method === 'GET' && pathname === '/') {
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      })
      return response.end(page)
    }
    if (method === 'GET' && pathname === '/api/applications') {
      return respond(response, 200, [...catalog].sort((a, b) => a.orderNumber - b.orderNumber))
    }
    const match = /^\/api\/applications\/(\d+)(\/order)?$/.exec(pathname)
    const item = match && catalog.find((row) => row.id === Number(match[1]))
    if (method === 'GET' && item && !match[2]) return respond(response, 200, item)
    if (method !== 'PATCH' || !item) return respond(response, 404, {error: 'Нет такой операции'})
    if (request.headers.origin && request.headers.origin !== 'http://' + request.headers.host) {
      return respond(response, 403, {error: 'Этот запрос не из демо'})
    }
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) {
      return respond(response, 415, {error: 'Ожидается JSON'})
    }
    let body = ''
    try {
      for await (const chunk of request) {
        body += chunk
        if (Buffer.byteLength(body) > 4096) {
          respond(response, 413, {error: 'Слишком большой запрос'})
          return
        }
      }
      const payload = JSON.parse(body)
      if (!payload || Array.isArray(payload) || typeof payload !== 'object') throw new Error()
      if (match[2]) {
        if (payload.orderNumber !== 1 || Object.keys(payload).length !== 1) throw new Error()
        const previous = catalog.find((card) => card.orderNumber === 1)
        if (previous && previous !== item) previous.orderNumber = item.orderNumber
        item.orderNumber = 1
      } else {
        const {name, description} = payload
        if (Object.keys(payload).length !== 2 || typeof name !== 'string' || typeof description !== 'string' ||
          !name.trim() || !description.trim() || name.length > 80 || description.length > 300) throw new Error()
        Object.assign(item, {name: name.trim(), description: description.trim()})
      }
      return respond(response, 200, item)
    } catch {
      return respond(response, 400, {error: 'Недопустимые поля карточки'})
    }
  })
}
async function listen(port) {
  const server = createDemo()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, loopback, resolve)
  })
  return server
}
async function runTests() {
  const server = await listen(0)
  const base = `http://${loopback}:${server.address().port}`
  const list = () => fetch(base + '/api/applications').then((r) => r.json())
  const patch = (suffix, body, origin) => fetch(base + '/api/applications/' + suffix, {
    method: 'PATCH',
    headers: {'Content-Type':'application/json', ...(origin ? {origin} : {})},
    body: JSON.stringify(body)
  })
  try {
    const response = await fetch(base)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-security-policy'), /connect-src 'self'/)
    const html = await response.text()
    assert.match(html, /Карточка сохранена/)
    assert.doesNotThrow(() => new Script(html.split('<script>')[1].split('</script>')[0]))
    assert.equal((await list())[0].id, 1)
    assert.equal((await patch('2', {name:'Тестовый таймер', description:'Только вымышленные данные.'})).status, 200)
    assert.equal((await patch('2/order', {orderNumber:1})).status, 200)
    assert.equal((await fetch(base + '/api/applications/2').then((r) => r.json())).name, 'Тестовый таймер')
    assert.deepEqual((await list()).map((x) => [x.id,x.orderNumber]), [[2,1],[1,2]])
    assert.equal((await patch('2', {name:' ', description:'x'})).status, 400)
    assert.equal((await patch('2', {name:'x', description:'y'}, 'https://other.invalid')).status, 403)
    assert.equal((await fetch(base + '/api/applications/999')).status, 404)
    assert.equal((await list())[0].name, 'Тестовый таймер')
    console.log('Nashi demo: HTML, read/edit/feature/reopen, validation and origin checks passed.')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}
if (process.argv.includes('--self-test')) {
  await runTests()
} else {
  const server = await listen(3955)
  console.log(`Nashi scenario: http://${loopback}:${server.address().port}/`)
}
