FROM node:20-alpine

WORKDIR /app

# Install deps first (cached layer)
COPY package.json package-lock.json ./
RUN npm ci

# Source code is volume-mounted at runtime for hot-reload
# COPY . . is only used if building for production

EXPOSE 9999

CMD ["npm", "run", "dev"]
