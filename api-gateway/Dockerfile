FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npx prisma generate # Crucial pour que Prisma fonctionne
EXPOSE 3000
CMD ["npm", "start"]
