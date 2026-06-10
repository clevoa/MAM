module.exports = {
  apps: [
    {
      name: "dropmidia-backend",
      cwd: "./backend",
      script: "dist/main.js", // Inicia o código compilado do NestJS
      env: {
        NODE_ENV: "production",
      },
    },
    {
      name: "dropmidia-frontend",
      cwd: "./frontend",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000", // Inicia o Next.js na porta 3000
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
