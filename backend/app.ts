import express from "express";
import routes from "./routes";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";

const app = express();

app.use(express.json());

app.use("/api", routes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
