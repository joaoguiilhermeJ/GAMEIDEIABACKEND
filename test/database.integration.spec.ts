import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';

const databaseUrl = testDatabaseUrl(process.env.TEST_DATABASE_URL);

const prisma = new PrismaService(
  new ConfigService<Environment, true>({
    DATABASE_URL: databaseUrl,
  }),
);
const rollback = new Error('Fim do cenário de teste');

function userData() {
  return {
    name: 'Pessoa de teste',
    email: `${randomUUID()}@test.invalid`,
    passwordHash: 'valor sintético',
    role: 'DEVELOPER' as const,
  };
}

afterAll(async () => prisma.$disconnect());

it('consulta relações e contagens derivadas e reverte a transação', async () => {
  const data = userData();
  await expect(
    prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { ...data, developerProfile: { create: {} } },
      });
      const game = await tx.game.create({
        data: { name: 'Teste', genre: 'RPG', developerId: user.id },
      });
      const post = await tx.post.create({
        data: {
          authorId: user.id,
          gameId: game.id,
          category: 'UPDATE',
          title: 'Update',
          content: 'Descrição',
        },
      });
      const comment = await tx.comment.create({
        data: { authorId: user.id, postId: post.id, content: 'Comentário' },
      });
      await tx.postLike.create({ data: { userId: user.id, postId: post.id } });
      await tx.commentLike.create({
        data: { userId: user.id, commentId: comment.id },
      });

      expect(
        await tx.post.findUniqueOrThrow({
          where: { id: post.id },
          select: {
            game: { select: { genre: true } },
            _count: { select: { comments: true, likes: true } },
            comments: { select: { _count: { select: { likes: true } } } },
          },
        }),
      ).toEqual({
        game: { genre: 'RPG' },
        _count: { comments: 1, likes: 1 },
        comments: [{ _count: { likes: 1 } }],
      });
      throw rollback;
    }),
  ).rejects.toBe(rollback);
  expect(
    await prisma.user.findUnique({ where: { email: data.email } }),
  ).toBeNull();
});

it.each(['UPDATE', 'COMPLAINT', 'IDEA'] as const)(
  'rejeita %s sem jogo e sem gênero por CHECK',
  async (category) => {
    await expect(
      prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data: userData() });
        await tx.$executeRaw`
        INSERT INTO posts (author_id, category, title, content)
        VALUES (${user.id}::uuid, ${category}::"PostCategory", 'Título', 'Conteúdo')
      `;
      }),
    ).rejects.toMatchObject({
      code: 'P2010',
      meta: { driverAdapterError: { cause: { originalCode: '23514' } } },
    });
  },
);

it.each(['post', 'comment'] as const)(
  'rejeita curtida duplicada em %s',
  async (resource) => {
    await expect(
      prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data: userData() });
        const post = await tx.post.create({
          data: {
            authorId: user.id,
            category: 'IDEA',
            genre: 'RPG',
            title: 'Ideia',
            content: 'Descrição',
          },
        });
        if (resource === 'post') {
          const data = { userId: user.id, postId: post.id };
          await tx.postLike.create({ data });
          await tx.postLike.create({ data });
        } else {
          const comment = await tx.comment.create({
            data: { authorId: user.id, postId: post.id, content: 'Comentário' },
          });
          const data = { userId: user.id, commentId: comment.id };
          await tx.commentLike.create({ data });
          await tx.commentLike.create({ data });
        }
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  },
);

it('rejeita referência externa duplicada', async () => {
  await expect(
    prisma.$transaction(async (tx) => {
      const data = {
        name: 'Referência de teste',
        genre: 'RPG',
        externalSource: 'test',
        externalId: randomUUID(),
      };
      await tx.game.create({ data });
      await tx.game.create({ data });
    }),
  ).rejects.toMatchObject({ code: 'P2002' });
});

it('rejeita publicação vinculada a um jogo inexistente', async () => {
  await expect(
    prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: userData() });
      await tx.post.create({
        data: {
          authorId: user.id,
          gameId: randomUUID(),
          category: 'COMPLAINT',
          title: 'Reclamação',
          content: 'Descrição',
        },
      });
    }),
  ).rejects.toMatchObject({ code: 'P2003' });
});
