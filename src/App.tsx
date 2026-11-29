import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  authenticateLunemo,
  createParty,
  fetchState,
  getToken,
  joinParty,
  leaveParty,
  lunemoConfig,
  logout,
  openTable,
  setToken,
  sitAt,
  type GameState,
  type PartyMember,
  type SharedTable
} from "./api";
import { readLunemoCallback, startLunemoSignIn } from "./lunemo";
import { FloorPlan, ROOMS, type Room, type RoomPresence } from "./floorplan";
import { AnimatedNumber, Celebration, type Win } from "./flair";
import { GameStage } from "./games";
import "./games-repair.css";
