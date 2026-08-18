import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { Prisma, User } from "@prisma/client";
import { prisma } from "../config/db";
import {
  EmailAlreadyRegisteredError,
  InvalidCredentialsError,
} from "../utils/errors";

import { env } from "../config/env";

const JWT_EXPIRES_IN = "7d";

type SafeUser = Omit<User, "passwordHash">;

export interface AuthResult {
  user: SafeUser;
  token: string;
}

const toSafeUser = (user: User): SafeUser => ({
  id: user.id,
  email: user.email,
  role: user.role,
  isActive: user.isActive,
  createdAt: user.createdAt,
});

const signToken = (user: User): string =>
  jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, {
    expiresIn: JWT_EXPIRES_IN,
  });

export async function registerUser(
  email: string,
  password: string,
): Promise<AuthResult> {
  let user: User;
  try {
    user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 10),
        role: "CUSTOMER", // self-registration never grants staff/admin
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new EmailAlreadyRegisteredError(email);
    }
    throw error;
  }

  return { user: toSafeUser(user), token: signToken(user) };
}

export async function loginUser(
  email: string,
  password: string,
): Promise<AuthResult> {
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    throw new InvalidCredentialsError();
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    throw new InvalidCredentialsError();
  }

  return { user: toSafeUser(user), token: signToken(user) };
}
