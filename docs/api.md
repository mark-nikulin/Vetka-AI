# Контракт фронтенда

Этот документ описывает интерфейс, который должен реализовать совместимый backend. Типы находятся в [src/shared/types.ts](../src/shared/types.ts) и [src/shared/api/contracts.ts](../src/shared/api/contracts.ts). Вызовы собраны в [src/shared/api/client.ts](../src/shared/api/client.ts).

## Подключение и сессия

Фронтенд в режиме `prod` обращается к `/api` на своём origin. Задайте `VITE_API_URL` для другого HTTP-адреса. Адрес WebSocket выводится из адреса API или берётся из `VITE_WS_URL`. Сборка считывает эти параметры при запуске или сборке Vite.

Запросы отправляются с `credentials: 'include'`. Сервер ставит cookie сеанса при входе или регистрации. VetkaAI использует HttpOnly cookie `vetka_session` на пути `/api`. Для прямого подключения с другого origin включите CORS с credentials и разрешите origin фронтенда для HTTP и WebSocket. Для локальной разработки используйте один hostname.

Все пути ниже указаны относительно `/api`. Успешные ответы в JSON, кроме `204`, WebSocket и скачивания файла. Ошибка имеет вид `{"message":"Описание ошибки"}`. Фронтенд обрабатывает `401` как отсутствие сессии. Остальные статусы включают `400` для некорректных данных, `403` для запрета доступа, `404` для отсутствующего ресурса, `409` для конфликта записи или загрузки, `413` для превышения лимита и `502–504` для ошибок Ollama.

| Метод и путь | Тело | Успешный ответ |
| --- | --- | --- |
| `GET /session` | | `200 {user}` |
| `POST /session` | `{email, password}` | `200 {user}`, начинает сессию |
| `POST /accounts` | `{name, email, password}` | `201 {user}`, начинает сессию |
| `DELETE /session` | | `204`, завершает сессию |
| `GET /workspace` | | `200 {userId, chats, branches, messages, transfers}` |

`user` содержит `id`, `name` и `email`. `GET /workspace` возвращает данные одного пользователя. Массив `messages` содержит каждое сообщение один раз, в его собственной ветке. `userId` помогает обнаружить смену аккаунта в другой вкладке. Демо дополнительно использует `POST /session/providers/{google|github}`.

После изменения данных сервер отправляет авторизованному `WS /events` событие `{"type":"workspace.changed"}`. Фронтенд после события или переподключения перечитывает `GET /workspace`. Клиентские WebSocket-сообщения не нужны.

## Чаты и ветки

Идентификаторы передаются строками. `Chat` содержит `id`, `userId`, `title`, `createdAt`. Даты в формате ISO 8601. `Branch` содержит `id`, `chatId`, `title`, `parentBranchId` и `forkMessageId`. У основной ветки последние два поля равны `null`.

| Метод и путь | Тело или параметры | Успешный ответ |
| --- | --- | --- |
| `GET /chats` | `q`, `activity=all\|active\|empty`, `page` от 1, `pageSize` от 1 до 100 | `200 {items, page, pageSize, total}` |
| `POST /chats` | `{title}` | `201 {chat, branch}` с основной веткой |
| `PATCH /chats/{id}` | `{title}` | `200 Chat` |
| `DELETE /chats/{id}` | | `204` |
| `GET /chats/{id}/branches` | | `200 Branch[]` |
| `POST /chats/{id}/branches` | `{title, parentBranchId, forkMessageId}` | `201 Branch` |
| `PATCH /branches/{id}` | `{title}` | `200 Branch` |
| `DELETE /branches/{id}` | | `204` |

Список чатов по умолчанию возвращает страницу 1 по 20 записей от новых к старым. `active` означает, что в чате есть хотя бы одно сообщение. Сервер проверяет, что точка ответвления есть в видимой истории родителя. Удаление дочерней ветки каскадное. API также предоставляет `GET /chats/{id}` и `GET /chats/{id}/transfers` для интеграций.

## Сообщения и перенос

`GET /branches/{id}/messages` возвращает хронологический `Message[]` с унаследованным префиксом. У унаследованных сообщений сохраняются исходные `id` и `branchId`. У сообщения обязательны `id`, `branchId`, `role` (`user` или `assistant`), `content` и `createdAt`. Допустимы поля `model`, `originId`, `attachments` и `requestContext`.

Для `POST /branches/{id}/messages` фронтенд использует `multipart/form-data`. Поле `message` содержит строку JSON. Каждому новому файлу соответствует поле `file:{id}`. Идентификаторы файлов числовые, уникальные внутри сообщения.

```json
{
  "content": "Продолжи обсуждение с учётом вложения",
  "model": "qwen2.5:0.5b",
  "thinking": false,
  "history": [{"messageId": "previous-message-id", "attachmentIds": [0]}],
  "includedAttachmentIds": [1]
}
```

В этом примере `history` включает сохранённое сообщение и его файл `0`, а часть `file:1` содержит новый файл. Можно передать файл для хранения и пропустить его ID в `includedAttachmentIds`. Пустой `history` означает запрос без прошлых сообщений. Backend проверяет ID по истории ветки и передаёт выбранные записи в порядке истории.

После успешной генерации сервер возвращает `201 Message` для пользовательского сообщения. Ассистентский ответ доступен через `GET /workspace` или `GET /branches/{id}/messages`. `requestContext` содержит фактически выбранные ID сообщений и файлов, включая отправленный запрос. В режиме `prod` пара сохраняется одной транзакцией. Если за время генерации список собственных сообщений ветки изменился, сервер возвращает `409`.

`attachments` состоит из записей `{id, name, type, path}`. `path` относителен к API, например `messages/previous-message-id/attachments/0`. `GET` по этому пути возвращает файл и заголовок `Content-Disposition`. Медиа и ссылки на вложения также используют cookie сессии.

`POST /transfers` принимает `{sourceBranchId, targetBranchId, messageIds}`. Возвращает `{messages, transfers}` и статус `201` для новых копий либо `200` для пустого результата. `transfers` состоит из записей `{id, sourceMessageId, resultMessageId}`. Копия получает свой `id` и сохраняет `originId` для дедупликации. История модели прошлых запросов через ссылку переноса автоматически не раскрывается.

## Модели

| Метод и путь | Тело или параметры | Успешный ответ |
| --- | --- | --- |
| `GET /models` | | `200 {models: string[]}` с локальными тегами Ollama |
| `GET /models/search` | `q`, до 100 символов | `200 {models: string[]}` с названиями из библиотеки |
| `GET /models/variants` | `name` из выдачи поиска | `200 {models: string[]}` с именами `model:tag` |
| `POST /models/pull` | `{model}`, например `qwen2.5:0.5b` | `202 {pull}` |
| `GET /models/pull` | | `200 {pull}`, до первой загрузки `pull: null` |

`pull` содержит `model`, `status` (`downloading`, `ready` или `failed`), `phase`, `completed`, `total` и `error`. Последние четыре поля могут быть `null`. Размеры указываются в байтах для текущего слоя. Пока статус `downloading`, фронтенд опрашивает GET. Когда статус становится `ready`, фронтенд перечитывает локальные модели. VetkaAI запускает одну загрузку за раз на процесс. Статус последней загрузки привязан к аккаунту и хранится до перезапуска процесса.

Текущий backend использует публичные страницы [поиска](https://ollama.com/search) и [тегов](https://ollama.com/library/qwen2.5/tags) для каталога. Контракт фронтенда принимает только JSON, поэтому другой backend может использовать собственный источник.

## Подключения OpenAI API

Все маршруты требуют сессию. В режиме `prod` клиент загружает подключения независимо от доступности Ollama. У каждого подключения есть только публичные поля `{id, endpoint}`.

| Метод и путь | Тело | Успешный ответ |
| --- | --- | --- |
| `GET /providers` | | `200 {endpoints: string[], providers: Provider[]}` |
| `POST /providers` | `{endpoint, apiKey}` | `201 Provider` |
| `DELETE /providers/{id}` | | `204` |
| `GET /providers/{id}/models` | | `200 {models: string[]}` |
| `POST /providers/{id}/transcriptions` | multipart, поля `model` и `file` | `200 {text}` |

`endpoint` должен совпадать с одним из `endpoints`. Повторное сохранение для этого адреса заменяет ключ и ID. Клиент передаёт ключ только при сохранении. Ответы и события его не содержат. Сохранение и загрузка списка моделей выполняются раздельно. При недоступности [GET /models](https://developers.openai.com/api/reference/resources/models/methods/list) можно передать ID модели вручную.

Для обращения к API добавьте `providerId` в JSON поля `message` вместе с `model`. Если ID отсутствует или равен `null`, используется Ollama. Неизвестное подключение возвращает `404`. Для внешних моделей сервер отправляет `model`, `messages` и `stream: false` в `POST /chat/completions`. Параметр `thinking` не передаётся. Фото передаются как [image_url с data URL](https://developers.openai.com/api/docs/guides/images-vision), текст файлов входит в `content`. Ограничения описаны в [руководстве](usage.md#вложения).

Распознавание принимает WebM, MP4, Ogg или WAV с MIME `audio/*` до 10 МиБ и вызывает `POST /audio/transcriptions`. Возвращённый текст добавляется к черновику. Сообщение создаёт только обычная отправка в ветку.

Отказ в доступе у провайдера даёт `403`, исчерпание квоты или ограничение частоты запросов даёт `429`, проблемы соединения и таймауты дают `502–504`. Текст ответа с ошибкой провайдера клиенту не передаётся.
