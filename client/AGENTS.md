## Ширина страниц

Для основного содержимого страницы используй один из трёх классов из `client/src/app/globals.css`. Ширина включает поля.

- `page-wide` — 1440px. Лента, шапка, подвал, гардероб, кабинет продавца и списки с большим количеством данных. Край содержимого совпадает с логотипом.
- `page-standard` — 1280px. Карточки товаров, журнал, информационные страницы и многостолбцовые формы.
- `page-narrow` — 768px. Одноколоночные формы, контакты и Telegram.

Контейнер ставится один раз на уровне страницы или общего layout. Для соседних секций, загрузки и результата используй один размер. Не задавай собственные max-width, горизонтальные поля или отрицательные отступы основному контейнеру. Поля составляют 16px до md и 24px с md. Внутри можно ограничивать длину строк, ширину карточек и диалогов. Полноэкранный чат на телефоне занимает всю доступную ширину.

Проверяй страницы на ширинах 320, 375, 768, 1024, 1440 и 1920px. Проверяй длинные названия, отсутствие горизонтальной прокрутки документа и совпадение краёв широких страниц с шапкой.

## Навигация назад

Для возврата на родительскую страницу используй `BackHeading` из `src/components/back-heading.tsx`. Укажи в `label` название места назначения, а в `href` его адрес. Действие справа передавай в `action` как кнопку. Для компактных панелей используй `BackControl` из `ui.tsx`. Не добавляй отдельную строку «← Назад» перед заголовком. Хлебные крошки, пагинация и шаги форм сохраняют свою навигацию.

## Действия рядом с заголовком

Используй `HeadingAction` из `src/components/ui.tsx` для ссылки или команды справа от заголовка. На экранах уже 640px показывай иконку по смыслу действия с доступным названием, подсказкой и областью нажатия 44 × 44px. На широких экранах показывай подпись. Не переноси одиночное действие под заголовок. Для длинных названий оставляй тексту гибкую ширину, проверяй размеры 320 и 375px. Фильтры и поля ввода должны оставаться понятными и доступными.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
