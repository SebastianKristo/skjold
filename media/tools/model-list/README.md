# Modelliste

Separat program under GNU AGPL v3, se LICENSE. Kilde for models.go og URL-hjelperne i main.go er [Silo Server](https://github.com/Silo-Server/silo-server/tree/51e73a177a9276aee79ad8ca70ad55a7f7fec8e9/internal/ai/llm). Skjold-tilpasning 30.12.2026 endrer pakkenavn, legger til en HTTP-tjeneste med egen feiltype og tilbyr hele denne programmets kildekode på /source.

Bygg med Go 1.23+ og kjør go test ./... og go run . i denne katalogen. Angi SKJOLD_MEDIA_AI_URL med /v1 og eventuelt SKJOLD_MEDIA_AI_KEY i miljøet. Tjenesten skal bare være tilgjengelig på internt containernett. GET /models lister modeller fra den konfigurerte tjenesten. Bruk docker compose --profile modeller up fra media-katalogen for å ta den i bruk med Skjold.
