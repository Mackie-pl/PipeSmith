---
trigger: always_on
---

# ElysiaJS Route Best Practices

This document outlines the best practices for creating new routes in ElysiaJS based on the official documentation.

## 🏗️ Folder Structure

### Recommended Structure

Use a **feature-based folder structure** where each feature has its own folder containing controllers, services, and models:

```
src/
├── modules/
│   ├── auth/
│   │   ├── index.ts      (Elysia controller)
│   │   ├── service.ts    (service)
│   │   └── model.ts      (model)
│   ├── user/
│   │   ├── index.ts      (Elysia controller)
│   │   ├── service.ts    (service)
│   │   └── model.ts      (model)
│   └── utils/
│       ├── a/
│       │   └── index.ts
│       └── b/
│           └── index.ts
```

### File Responsibilities

- **Controller**: Handle HTTP routing, request validation, and cookies
- **Service**: Handle business logic, decoupled from Elysia controller
- **Model**: Define data structure and validation for requests and responses - but remember, create it only when PRISMABOX and inferred types aren't sufficient.

## ⛓️ Method Chaining Rules

### ✅ DO: Always Use Method Chaining

Elysia's type system is complex and every method returns a new type reference. Always use method chaining to ensure type integrity:

```typescript
import { Elysia } from "elysia";

new Elysia()
  .state("build", 1) // Store is strictly typed
  .get("/", ({ store: { build } }) => build)
  .listen(3000);
```

### ❌ DON'T: Break Method Chaining

Without method chaining, Elysia doesn't save new types, leading to no type inference:

```typescript
// ❌ Don't do this
import { Elysia } from "elysia";

const app = new Elysia();
app.state("build", 1);
app.get("/", ({ store: { build } }) => build); // Property 'build' does not exist
app.listen(3000);
```

## 🎮 Controller Best Practices

### ✅ DO: Use Elysia as Controller

Treat an Elysia instance as a controller itself:

```typescript
import { Elysia } from "elysia";
import { Service } from "./service";

export const auth = new Elysia({ prefix: "/auth" }).post(
  "/sign-in",
  ({ body, cookie: { session } }) => {
    const response = await Auth.signIn(body);
    session.value = response.token;
    return response;
  },
  {
    body: AuthModel.signInBody,
    response: {
      200: AuthModel.signInResponse,
      400: AuthModel.signInInvalid,
    },
  }
);
```

### ❌ DON'T: Create Separate Controllers

Don't create separate controller classes and pass Context types:

```typescript
// ❌ Don't do this
import { Elysia, t, type Context } from "elysia";

abstract class Controller {
  static root(context: Context) {
    return Service.doStuff(context.stuff);
  }
}

new Elysia().get("/", Controller.hi); // Don't pass entire controller methods
```

**Why avoid this:**

1. Elysia type is complex and depends on plugins and chaining
2. Hard to type - Elysia types change with decorators and store
3. Type casting may lead to loss of type integrity
4. Makes static analysis harder for Sucrose (Elysia's compiler)

### ✅ DO: Add export type at the end of controller

eg. export type EvaluationExamples = typeof evaluationExamples;

## 🏷️ Model Best Practices

### ✅ DO: Use Elysia's Validation System

Define models using Elysia's built-in validation:

```typescript
import { t } from "elysia";

export namespace AuthModel {
  // Define DTO for Elysia validation
  export const signInBody = t.Object({
    username: t.String(),
    password: t.String(),
  });

  // Define TypeScript type
  export type signInBody = typeof signInBody.static;

  export const signInResponse = t.Object({
    username: t.String(),
    token: t.String(),
  });
  export type signInResponse = typeof signInResponse.static;

  export const signInInvalid = t.Literal("Invalid username or password");
  export type signInInvalid = typeof signInInvalid.static;
}
```

### ❌ DON'T: Use Classes or Interfaces as Models

Avoid declaring class instances or separate interfaces:

```typescript
// ❌ Don't do this
class CustomBody {
  username: string;
  password: string;

  constructor(username: string, password: string) {
    this.username = username;
    this.password = password;
  }
}

// ❌ Don't do this either
interface ICustomBody {
  username: string;
  password: string;
}
```

### ❌ DON'T: Declare Types Separate from Models

Don't declare types separately - use `typeof` with `.static`:

```typescript
// ❌ Don't do this
const customBody = t.Object({
  username: t.String(),
  password: t.String(),
});

type CustomBody = {
  username: string;
  password: string;
};

// ✅ Do this instead
const customBody = t.Object({
  username: t.String(),
  password: t.String(),
});
type CustomBody = typeof customBody.static;
```

### Group Models for Organization

Group related models into a single object:

```typescript
import { t } from "elysia";

export const AuthModel = {
  signIn: t.Object({
    username: t.String(),
    password: t.String(),
  }),
  signUp: t.Object({
    username: t.String(),
    password: t.String(),
    email: t.String(),
  }),
};
```

## 🔧 Service Best Practices

### ✅ DO: Abstract Non-Request Dependent Services

Use abstract classes for services that don't need to store properties:

```typescript
import { status } from "elysia";
import type { AuthModel } from "./model";

export abstract class Auth {
  static async signIn({ username, password }: AuthModel.signInBody) {
    const user = await sql`
      SELECT password FROM users 
      WHERE username = ${username} 
      LIMIT 1`;

    if (!(await Bun.password.verify(password, user.password))) {
      // Throw HTTP error directly
      throw status(
        400,
        "Invalid username or password" satisfies AuthModel.signInInvalid
      );
    }

    return {
      username,
      token: await generateAndSaveTokenToDB(user.id),
    };
  }
}
```

### ❌ DON'T: Pass Entire Context to Services

Keep services decoupled from Elysia context when possible.

## 🧪 Testing Routes

Test your routes using the `handle` method to directly call functions:

```typescript
import { Elysia } from "elysia";
import { Service } from "./service";
import { describe, it, expect } from "bun:test";

const app = new Elysia().get("/", ({ stuff }) => {
  Service.doStuff(stuff);
  return "ok";
});

describe("Controller", () => {
  it("should work", async () => {
    const response = await app
      .handle(new Request("http://localhost/"))
      .then((x) => x.text());

    expect(response).toBe("ok");
  });
});
```

## 📋 Quick Checklist for New Routes

When creating new routes, ensure you:

- [ ] Use method chaining for all Elysia operations
- [ ] Define models using Elysia's validation system (`t.Object`, etc.)
- [ ] Extract types using `typeof model.static`
- [ ] Keep business logic in separate service files
- [ ] Use Elysia instance as the controller (don't create separate controller classes)
- [ ] Organize files in feature-based folder structure
- [ ] Add proper request/response validation schemas
- [ ] Write tests using the `handle` method
- [ ] Use prefixes for route grouping when appropriate
- [ ] Handle errors using Elysia's `status` function

## 🎯 Example Complete Route Implementation

```typescript
// model.ts
import { t } from "elysia";

export namespace UserModel {
  export const createUser = t.Object({
    username: t.String(),
    email: t.String(),
    password: t.String(),
  });
  export type createUser = typeof createUser.static;

  export const userResponse = t.Object({
    id: t.String(),
    username: t.String(),
    email: t.String(),
  });
  export type userResponse = typeof userResponse.static;
}

// service.ts
import { status } from "elysia";
import type { UserModel } from "./model";

export abstract class UserService {
  static async createUser(
    data: UserModel.createUser
  ): Promise<UserModel.userResponse> {
    // Business logic here
    const existingUser = await checkUserExists(data.username);

    if (existingUser) {
      throw status(409, "User already exists");
    }

    return await createUserInDB(data);
  }
}

// index.ts (controller)
import { Elysia } from "elysia";
import { UserService } from "./service";
import { UserModel } from "./model";

export const userRoutes = new Elysia({ prefix: "/users" }).post(
  "/",
  async ({ body }) => {
    return await UserService.createUser(body);
  },
  {
    body: UserModel.createUser,
    response: {
      201: UserModel.userResponse,
      409: t.Literal("User already exists"),
    },
  }
);
```

---

_This guide is based on the official ElysiaJS documentation. For more details, visit [ElysiaJS Best Practices](https://elysiajs.com/essential/best-practice)._
