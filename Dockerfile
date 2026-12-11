FROM node:24-alpine AS builder

RUN apk add --no-cache libc6-compat python3 make g++ openssl

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm_package_config_node_gyp_nodedir=/usr/local npm ci --engine-strict

COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src

RUN npm run build

FROM node:24-alpine
RUN apk add --no-cache libc6-compat python3 make g++ openssl

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY package.json ./

EXPOSE 3002

CMD ["node", "dist/main.js"]
