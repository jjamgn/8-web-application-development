import { PrismaClient } from '@prisma/client';
import { seedRooms } from './seed.js';
const db = new PrismaClient();
try { await seedRooms(db); } finally { await db.$disconnect(); }
