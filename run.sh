bun create elysia app
cd app
bun add @prisma/client @opentelemetry/api @opentelemetry/sdk-node

npx prisma generate

# uvicorn spacy_service:app --reload