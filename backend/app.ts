import express from "express";
import swaggerUi from "swagger-ui-express";
import routes from "./routes";
import openapiSpec from "./openapi";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";

const app = express();

app.use(express.json());

// Interactive API docs. The raw spec is served first so /swagger.json is not
// swallowed by the Swagger UI asset router.
app.get("/api/docs/swagger.json", (_req, res) => {
    res.json(openapiSpec);
});
app.use(
    "/api/docs",
    swaggerUi.serve,
    swaggerUi.setup(openapiSpec, {
        customSiteTitle: "Inventory Management System API",
        swaggerOptions: {
            persistAuthorization: true,
            displayRequestDuration: true
        }
    })
);

app.use("/api", routes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
