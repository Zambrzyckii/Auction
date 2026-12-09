FROM node:26-slim AS build
WORKDIR /source
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx ng build

FROM nginx:1.31.10-alpine
RUN rm -rf /usr/share/nginx/html
COPY --from=build /source/dist/auction-frontend/browser /usr/share/nginx/html
COPY --from=build /source/dist/auction-frontend/3rdpartylicenses.txt /usr/share/nginx/html/
