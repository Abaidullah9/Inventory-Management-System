import { asyncHandler } from "../middleware/async-handler";
import { sendSuccess } from "../middleware/response-handler";
import { registerUser as registerUserService, loginUser as loginUserService } from "../services/user.service";
import { ValidationError } from "../utils/errors";

export const registerUser = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        throw new ValidationError("email and password are required");
    }

    const { user, token } = await registerUserService(email, password);
    sendSuccess(res, { user, token }, 201);
});

export const loginUser = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        throw new ValidationError("email and password are required");
    }

    const { user, token } = await loginUserService(email, password);
    sendSuccess(res, { user, token });
});
