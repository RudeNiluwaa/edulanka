import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // ── Admin User ──────────────────────────────────────────────
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@gmail.com';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';

  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (!existingAdmin) {
    const hashedPassword = await bcrypt.hash(adminPassword, 12);
    await prisma.user.create({
      data: {
        email: adminEmail,
        password: hashedPassword,
        role: Role.ADMIN,
        isEmailVerified: true,
        isPhoneVerified: true,
        isActive: true,
      },
    });
    console.log(`✅ Admin user created: ${adminEmail}`);
  } else {
    console.log(`ℹ️  Admin user already exists: ${adminEmail}`);
  }

  // ── Sample Student ──────────────────────────────────────────
  const studentEmail = 'student@edulanka.lk';
  const existingStudent = await prisma.user.findUnique({
    where: { email: studentEmail },
  });

  if (!existingStudent) {
    const hashedPassword = await bcrypt.hash('Student@123', 12);
    const studentUser = await prisma.user.create({
      data: {
        email: studentEmail,
        password: hashedPassword,
        role: Role.STUDENT,
        isEmailVerified: true,
        isActive: true,
      },
    });

    await prisma.student.create({
      data: {
        userId: studentUser.id,
        firstName: 'Kasun',
        lastName: 'Perera',
        phone: '+94771234567',
        district: 'Colombo',
        city: 'Dehiwala',
      },
    });
    console.log(`✅ Sample student created: ${studentEmail}`);
  }

  // ── Sample Verified Teacher ─────────────────────────────────
  const teacherEmail = 'teacher@edulanka.lk';
  const existingTeacher = await prisma.user.findUnique({
    where: { email: teacherEmail },
  });

  if (!existingTeacher) {
    const hashedPassword = await bcrypt.hash('Teacher@123', 12);
    const teacherUser = await prisma.user.create({
      data: {
        email: teacherEmail,
        password: hashedPassword,
        role: Role.TEACHER,
        isEmailVerified: true,
        isPhoneVerified: true,
        isActive: true,
      },
    });

    const teacher = await prisma.teacher.create({
      data: {
        userId: teacherUser.id,
        fullName: 'Nimali Silva',
        nic: '199512345678',
        gender: 'FEMALE',
        phone: '+94777654321',
        district: 'Colombo',
        city: 'Nugegoda',
        bio: 'Experienced mathematics and science teacher with 5+ years of teaching at O/L and A/L levels. Specializing in Combined Mathematics and Physics.',
        verificationStatus: 'VERIFIED',
        verificationLevel: 4,
        isVerified: true,
        averageRating: 4.8,
        totalReviews: 12,
        totalStudents: 45,
        totalBookings: 120,
      },
    });

    // Education
    await prisma.teacherEducation.create({
      data: {
        teacherId: teacher.id,
        level: 'GRADUATE',
        university: 'University of Colombo',
        degreeName: 'BSc in Mathematics',
        status: 'COMPLETED',
      },
    });

    // Subjects
    await prisma.teacherSubject.createMany({
      data: [
        { teacherId: teacher.id, category: 'OL', subjects: ['Mathematics', 'Science', 'ICT'] },
        { teacherId: teacher.id, category: 'AL_SCIENCE', subjects: ['Combined Mathematics', 'Physics'] },
      ],
    });

    // Mediums
    await prisma.teacherMedium.createMany({
      data: [
        { teacherId: teacher.id, medium: 'SINHALA' },
        { teacherId: teacher.id, medium: 'ENGLISH' },
      ],
    });

    // Methods
    await prisma.teacherMethod.createMany({
      data: [
        { teacherId: teacher.id, method: 'ONLINE_INDIVIDUAL' },
        { teacherId: teacher.id, method: 'ONLINE_GROUP' },
        { teacherId: teacher.id, method: 'HOME_VISIT_INDIVIDUAL' },
      ],
    });

    // Service Areas
    await prisma.teacherServiceArea.createMany({
      data: [
        { teacherId: teacher.id, district: 'Colombo', city: 'Nugegoda' },
        { teacherId: teacher.id, district: 'Colombo', city: 'Maharagama' },
        { teacherId: teacher.id, district: 'Colombo', city: 'Dehiwala' },
      ],
    });

    // Pricing
    await prisma.teacherPricing.createMany({
      data: [
        { teacherId: teacher.id, method: 'ONLINE_INDIVIDUAL', monthlyFee: 5000 },
        { teacherId: teacher.id, method: 'ONLINE_GROUP', monthlyFee: 3000 },
        { teacherId: teacher.id, method: 'HOME_VISIT_INDIVIDUAL', monthlyFee: 8000 },
      ],
    });

    // Availability
    await prisma.teacherAvailability.createMany({
      data: [
        { teacherId: teacher.id, dayOfWeek: 1, startTime: '09:00', endTime: '17:00' },
        { teacherId: teacher.id, dayOfWeek: 2, startTime: '09:00', endTime: '17:00' },
        { teacherId: teacher.id, dayOfWeek: 3, startTime: '09:00', endTime: '17:00' },
        { teacherId: teacher.id, dayOfWeek: 4, startTime: '09:00', endTime: '17:00' },
        { teacherId: teacher.id, dayOfWeek: 5, startTime: '09:00', endTime: '13:00' },
        { teacherId: teacher.id, dayOfWeek: 6, startTime: '09:00', endTime: '13:00', isAvailable: true },
      ],
    });

    console.log(`✅ Sample teacher created: ${teacherEmail}`);
  }

  console.log('✅ Database seeded successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
