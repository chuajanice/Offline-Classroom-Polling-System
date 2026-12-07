# Pollify

Pollify runs classroom activities over trusted HTTPS on a local network. It includes a classroom app for instructors and students and a separate administrator console.

## Run on the classroom network

Follow the [Docker setup guide](docs/DOCKER-SETUP.md) to configure MySQL, prepare the mkcert certificates, and start both apps with Docker Compose. Share the classroom HTTPS URL with users after the public mkcert root certificate is trusted on their devices.

## Local development

Install dependencies in the repository root and in `apps/admin`, configure each app's environment, and generate the Prisma clients as described in the [database setup](README-PHASE1.md) and [admin guide](docs/admin/README.md). Use the HTTPS certificate filenames in the [Docker guide](docs/DOCKER-SETUP.md#33-create-the-https-certificates). For native development, place the classroom pair in `certificates/` and the administrator pair in `apps/admin/certificates/`, or point `ADMIN_CERT_DIR` at the administrator pair.

Run `npm run dev` in each app’s folder. Development listens on loopback over HTTPS at `https://localhost:3000` and `https://localhost:3001/admin/login`. Use Compose or the production HTTPS start commands for access from other devices.

See the [administrator guide](docs/admin/README.md) for instructor accounts, device enrollment, and audit logs.
