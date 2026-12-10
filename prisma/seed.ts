import { randomBytes, scryptSync } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

if (!process.env.DATABASE_URL && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile();
  } catch {
    // Ignore when .env is absent (e.g. environment variables injected by Docker)
  }
}

const prisma = new PrismaClient();

function hashPasswordSync(password: string): string {
  const saltHex = randomBytes(16).toString('hex');
  const derivedHex = scryptSync(password, saltHex, 64).toString('hex');
  return `${saltHex}:${derivedHex}`;
}

const DEFAULT_WAREHOUSES = [
  {
    name: 'Киев — Центральный хаб',
    city: 'Киев',
    address: 'пр. Степана Бандеры, 21',
    latitude: 50.4501,
    longitude: 30.5234,
  },
  {
    name: 'Львов — Западный склад',
    city: 'Львов',
    address: 'ул. Городоцкая, 174',
    latitude: 49.8397,
    longitude: 24.0297,
  },
  {
    name: 'Одесса — Портовый терминал',
    city: 'Одесса',
    address: 'ул. Балковская, 120',
    latitude: 46.4825,
    longitude: 30.7233,
  },
  {
    name: 'Днепр — Логистический центр',
    city: 'Днепр',
    address: 'Запорожское шоссе, 37',
    latitude: 48.4647,
    longitude: 35.0462,
  },
  {
    name: 'Харьков — Восточный склад',
    city: 'Харьков',
    address: 'пр. Гагарина, 181',
    latitude: 49.9935,
    longitude: 36.2304,
  },
];

async function seed(): Promise<void> {
  await prisma.user.upsert({
    where: { email: 'demo@inventory.local' },
    create: {
      email: 'demo@inventory.local',
      name: 'Demo User',
      role: 'ADMIN',
      passwordHash: hashPasswordSync('Demo1234!'),
    },
    update: {},
  });

  const seededWarehouses: Array<{ id: number }> = [];
  for (const warehouse of DEFAULT_WAREHOUSES) {
    const record = await prisma.warehouse.upsert({
      where: {
        name_city: {
          name: warehouse.name,
          city: warehouse.city,
        },
      },
      create: warehouse,
      update: {},
      select: { id: true },
    });
    seededWarehouses.push(record);
  }

  const unassignedOrders = await prisma.order.findMany({
    where: { warehouseId: null },
    select: { id: true },
    orderBy: { id: 'asc' },
  });

  if (unassignedOrders.length > 0 && seededWarehouses.length > 0) {
    await prisma.$transaction(
      unassignedOrders.map((order, index) =>
        prisma.order.update({
          where: { id: order.id },
          data: {
            warehouseId: seededWarehouses[index % seededWarehouses.length].id,
          },
        }),
      ),
    );
    console.log(
      `Assigned warehouses to ${unassignedOrders.length} existing orders.`,
    );
  }

  const existingCount = await prisma.order.count();
  if (existingCount > 0) {
    console.log(`Seed skipped: ${existingCount} orders already exist.`);
    return;
  }

  await prisma.$transaction(async (tx) => {
    const order1 = await tx.order.create({
      data: {
        title: 'Длинное предлинное длиннючее название прихода',
        description: 'Поставка компьютерных комплектующих и мониторов',
        date: new Date('2017-04-06T12:09:33.000Z'),
      },
    });

    const order2 = await tx.order.create({
      data: {
        title: 'Длинное название прихода',
        description: 'Плановая поставка периферии и рабочих станций',
        date: new Date('2017-09-06T12:09:33.000Z'),
      },
    });

    const order3 = await tx.order.create({
      data: {
        title: 'Длинное предлинное длиннючее название прихода №3',
        description: 'Поставка материнских плат и серверных компонентов',
        date: new Date('2017-06-06T12:09:33.000Z'),
      },
    });

    const order4 = await tx.order.create({
      data: {
        title: 'Длинное предлинное название прихода №4',
        description: 'Резервная поставка комплектующих',
        date: new Date('2017-02-06T12:09:33.000Z'),
      },
    });

    const productsData = [
      {
        serialNumber: '12.3456789',
        isNew: true,
        photo: null,
        title: 'Gigabyte Technology X58-USB3 (Socket 1366) 6 X58-USB3',
        type: 'Motherboards',
        specification: 'Socket 1366, ATX',
        guaranteeStart: new Date('2017-04-06T00:00:00.000Z'),
        guaranteeEnd: new Date('2025-08-06T00:00:00.000Z'),
        date: new Date('2017-09-06T12:09:33.000Z'),
        orderId: order1.id,
        prices: [
          { value: '1200.00', symbol: 'USD', isDefault: false },
          { value: '120000.25', symbol: 'UAH', isDefault: true },
        ],
      },
      {
        serialNumber: '12.3456790',
        isNew: false,
        photo: null,
        title: 'Dell UltraSharp U2723QE 27" 4K IPS',
        type: 'Monitors',
        specification: '27" 4K UHD IPS',
        guaranteeStart: new Date('2017-04-06T00:00:00.000Z'),
        guaranteeEnd: new Date('2025-08-06T00:00:00.000Z'),
        date: new Date('2017-09-06T12:09:33.000Z'),
        orderId: order1.id,
        prices: [
          { value: '1300.00', symbol: 'USD', isDefault: false },
          { value: '130000.25', symbol: 'UAH', isDefault: true },
        ],
      },
      {
        serialNumber: '1234',
        isNew: true,
        photo: null,
        title: 'Samsung Odyssey G5 32" Curved',
        type: 'Monitors',
        specification: '32" QHD 144Hz',
        guaranteeStart: new Date('2017-06-29T00:00:00.000Z'),
        guaranteeEnd: new Date('2024-06-29T00:00:00.000Z'),
        date: new Date('2017-06-29T12:09:33.000Z'),
        orderId: order2.id,
        prices: [
          { value: '100.00', symbol: 'USD', isDefault: false },
          { value: '2600.00', symbol: 'UAH', isDefault: true },
        ],
      },
      {
        serialNumber: '98.7654321',
        isNew: true,
        photo: null,
        title: 'Keychron Q1 Pro Mechanical Keyboard',
        type: 'Keyboards',
        specification: 'Wireless QMK/VIA Aluminum',
        guaranteeStart: new Date('2017-09-06T00:00:00.000Z'),
        guaranteeEnd: new Date('2023-09-06T00:00:00.000Z'),
        date: new Date('2017-09-06T12:09:33.000Z'),
        orderId: order2.id,
        prices: [
          { value: '200.00', symbol: 'USD', isDefault: false },
          { value: '5200.00', symbol: 'UAH', isDefault: true },
        ],
      },
      {
        serialNumber: '45.1122334',
        isNew: true,
        photo: null,
        title: 'ASUS ROG Maximus Z790 Hero',
        type: 'Motherboards',
        specification: 'LGA 1700, DDR5',
        guaranteeStart: new Date('2017-06-06T00:00:00.000Z'),
        guaranteeEnd: new Date('2025-06-06T00:00:00.000Z'),
        date: new Date('2017-06-06T12:09:33.000Z'),
        orderId: order3.id,
        prices: [
          { value: '1500.85', symbol: 'USD', isDefault: false },
          { value: '25.25', symbol: 'UAH', isDefault: true },
        ],
      },
      {
        serialNumber: '45.9988776',
        isNew: false,
        photo: null,
        title: 'ThinkPad X1 Carbon Gen 11',
        type: 'Laptops',
        specification: '14" 2.8K OLED, 32GB RAM',
        guaranteeStart: new Date('2017-06-06T00:00:00.000Z'),
        guaranteeEnd: new Date('2025-06-06T00:00:00.000Z'),
        date: new Date('2017-06-06T12:09:33.000Z'),
        orderId: order3.id,
        prices: [
          { value: '1000.00', symbol: 'USD', isDefault: false },
          { value: '25.00', symbol: 'UAH', isDefault: true },
        ],
      },
      {
        serialNumber: '77.5544332',
        isNew: true,
        photo: null,
        title: 'LG UltraGear 27GP850-B',
        type: 'Monitors',
        specification: '27" Nano IPS 165Hz',
        guaranteeStart: new Date('2017-02-06T00:00:00.000Z'),
        guaranteeEnd: new Date('2024-02-06T00:00:00.000Z'),
        date: new Date('2017-02-06T12:09:33.000Z'),
        orderId: order4.id,
        prices: [
          { value: '350.00', symbol: 'USD', isDefault: false },
          { value: '9100.00', symbol: 'UAH', isDefault: true },
        ],
      },
      {
        serialNumber: '77.5544333',
        isNew: false,
        photo: null,
        title: 'Logitech MX Mechanical Mini',
        type: 'Keyboards',
        specification: 'Tactile Quiet Low-Profile',
        guaranteeStart: new Date('2017-02-06T00:00:00.000Z'),
        guaranteeEnd: new Date('2024-02-06T00:00:00.000Z'),
        date: new Date('2017-02-06T12:09:33.000Z'),
        orderId: order4.id,
        prices: [
          { value: '150.00', symbol: 'USD', isDefault: false },
          { value: '3900.00', symbol: 'UAH', isDefault: true },
        ],
      },
    ];

    for (const item of productsData) {
      const { prices, ...productFields } = item;
      await tx.product.create({
        data: {
          ...productFields,
          prices: {
            create: prices,
          },
        },
      });
    }
  });

  console.log('Seed completed: created 4 orders and 8 products.');
}

seed()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
