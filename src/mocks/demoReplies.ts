import type { Attachment, Message, OutgoingMessage } from '../shared/types';
import { vetkaChatId } from './fixtures/chats';
import { newId } from './messages';

const htmlAnswer = `Начни с файла index.html. HTML задаёт структуру страницы: <h1> — заголовок, <p> — абзац, <a> — ссылка.

<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8">
    <title>Моя первая страница</title>
  </head>
  <body>
    <h1>Привет!</h1>
    <p>Это моя первая веб-страница.</p>
  </body>
</html>

Сохрани файл и открой его в браузере. Поменяй текст внутри <h1> и обнови страницу, чтобы увидеть результат.`;

const viteAnswer = `Открой терминал в папке проекта, где лежит package.json. Добавь Vite как зависимость для разработки:

npm install -D vite

Запусти локальный сервер:

npx vite

Открой адрес из строки Local в терминале. Оставь терминал открытым, пока работаешь над страницей. Чтобы остановить сервер, нажми Ctrl+C.`;

export function createDemoReply(chatId: string, prompt: Message<Attachment>, thinking: OutgoingMessage['thinking']): Message<Attachment> | undefined {
    if (chatId !== vetkaChatId) return;

    const question = prompt.content.normalize('NFKC').toLowerCase();
    const asksAboutVite = /\bvite\b/.test(question) && /сервер|запуст|подня|server|run|start/.test(question);
    const asksAboutHtml = /\bhtml\b/.test(question) && /писа|нача|изуч|write|start|learn/.test(question);
    const content = asksAboutVite ? viteAnswer : asksAboutHtml ? htmlAnswer : undefined;
    if (!content) return;

    return {
        id: newId(),
        branchId: prompt.branchId,
        role: 'assistant',
        content,
        createdAt: new Date(Date.parse(prompt.createdAt) + 1).toISOString(),
        model: prompt.model,
        demoPlayback: {
            mode: thinking ? 'gradual' : 'instant',
            startsAt: Date.now() + (thinking ? 500 : 0),
            durationMs: thinking ? 4200 : 2000,
        },
    };
}
