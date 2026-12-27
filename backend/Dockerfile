FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api-healthcheck ./cmd/healthcheck
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/import-d1 ./cmd/import-d1
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/seed-admin ./cmd/seed-admin

FROM alpine:3.22
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates && addgroup -S app && adduser -S -G app app
WORKDIR /app
COPY --from=build /out/api /app/api
COPY --from=build /out/api-healthcheck /app/api-healthcheck
COPY --from=build /out/import-d1 /app/import-d1
COPY --from=build /out/seed-admin /app/seed-admin
USER app
EXPOSE 8080
ENTRYPOINT ["/app/api"]
