// Fixture: a type-only import of another workspace package by name is not allowed (ENG-51).
import type { Thing } from "@tic-tac-toe/server";

export type Ws = Thing;
