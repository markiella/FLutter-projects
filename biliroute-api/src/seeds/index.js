const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');

dotenv.config();

const User = require('../models/User');
const Destination = require('../models/Destination');
const FieldSurvey = require('../models/FieldSurvey');
const Route = require('../models/Route');
const TransportProvider = require('../models/TransportProvider');
const TransportSchedule = require('../models/TransportSchedule');
const Advisory = require('../models/Advisory');
const RecommendationSettings = require('../models/RecommendationSettings');
const AuditLog = require('../models/AuditLog');
const { resolveSeedAccounts } = require('./seedCredentials');

const seedData = async () => {
  let accounts;
  try {
    // B-03: no default passwords; refuse before touching the database.
    accounts = resolveSeedAccounts(process.env);
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }

  try {
    console.log('🔄 Connecting to MongoDB for seeding...');
    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ Connected to MongoDB.');

    const isReset = process.argv.includes('--reset');

    if (isReset) {
      console.log('🧹 Reset flag detected. Clearing existing database collections...');
      await User.deleteMany({});
      await Destination.deleteMany({});
      await FieldSurvey.deleteMany({});
      await Route.deleteMany({});
      await TransportProvider.deleteMany({});
      await TransportSchedule.deleteMany({});
      await Advisory.deleteMany({});
      await RecommendationSettings.deleteMany({});
      await AuditLog.deleteMany({});
      console.log('✨ All collections cleared.');
    }

    console.log('\n==================================================');
    console.log('SEEDING PHASE 2B DATABASE RECORDS');
    console.log('==================================================\n');

    // ─── 1. Recommendation Settings (4 Profiles) ────────────────────────────
    // The 'safer' profile and its safety weight were removed; the remaining
    // weights below are the old values with safety's share proportionally
    // redistributed, so each profile still sums to exactly 100.
    console.log('1️⃣ Seeding recommendation_settings...');
    const profiles = [
      {
        profileKey: 'budget',
        profileLabel: 'Budget-Friendly',
        description: 'Prioritizes lowest total fare',
        weights: { cost: 46, time: 24, transfers: 18, scheduleAvailability: 12 },
      },
      {
        profileKey: 'fastest',
        profileLabel: 'Fastest Route',
        description: 'Prioritizes shortest travel time',
        weights: { cost: 17, time: 50, transfers: 22, scheduleAvailability: 11 },
      },
      {
        profileKey: 'fewer_transfers',
        profileLabel: 'Fewer Transfers',
        description: 'Prioritizes routes with minimum vehicle switches',
        weights: { cost: 17, time: 22, transfers: 50, scheduleAvailability: 11 },
      },
      {
        profileKey: 'recommended',
        profileLabel: 'Balanced Recommended',
        description: 'Balanced default route recommendation',
        weights: { cost: 31, time: 31, transfers: 25, scheduleAvailability: 13 },
      },
    ];

    for (const p of profiles) {
      await RecommendationSettings.findOneAndUpdate(
        { profileKey: p.profileKey },
        p,
        { upsert: true, new: true }
      );
    }
    console.log('  ✅ 5 recommendation profiles seeded.');

    // ─── 2. Admin & Tourist Users ─────────────────────────────────────────────
    console.log('\n2️⃣ Seeding admin and tourist user accounts...');
    const salt = await bcrypt.genSalt(10);
    const adminPasswordHash = await bcrypt.hash(accounts.admin.password, salt);

    const adminUser = await User.findOneAndUpdate(
      { email: accounts.admin.email },
      {
        fullName: accounts.admin.fullName,
        email: accounts.admin.email,
        passwordHash: adminPasswordHash,
        role: 'admin',
        emailVerified: true,
        emailVerifiedAt: new Date(),
      },
      { upsert: true, new: true }
    );
    console.log(`  ✅ Admin user seeded: ${adminUser.email}`);

    if (accounts.tourist) {
      const touristPasswordHash = await bcrypt.hash(accounts.tourist.password, salt);
      const touristUser = await User.findOneAndUpdate(
        { email: accounts.tourist.email },
        {
          fullName: accounts.tourist.fullName,
          email: accounts.tourist.email,
          passwordHash: touristPasswordHash,
          role: 'tourist',
          emailVerified: true,
          emailVerifiedAt: new Date(),
        },
        { upsert: true, new: true }
      );
      console.log(`  ✅ Demo tourist user seeded: ${touristUser.email}`);
    } else {
      console.log(`  ⏭️  Demo tourist not created (${accounts.touristSkipReason}).`);
    }

    // ─── 3. Destinations ──────────────────────────────────────────────────────
    console.log('\n3️⃣ Seeding destinations...');

    // Sambawan Island — FIELD VERIFIED ✅ (Primary research data)
    // Coordinates: [longitude, latitude] = [124.26429026111757, 11.766384941701004]
    const sambawanDoc = await Destination.findOneAndUpdate(
      { slug: 'sambawan-island' },
      {
        slug: 'sambawan-island',
        name: 'Sambawan Island',
        category: 'Islands',
        description: 'A series of volcanic islets with white sand beaches, crystal clear waters, and panoramic hilltop views. Sourced via BiliRoute on-site primary research.',
        location: {
          municipality: 'Maripipi',
          barangay: 'Sambawan',
          province: 'Biliran Province',
          region: 'Eastern Visayas (Region VIII)',
        },
        geoJson: {
          type: 'Point',
          // EXACT [longitude, latitude] ORDER — MUST NOT BE REVERSED
          coordinates: [124.26429026111757, 11.766384941701004],
        },
        fees: {
          entrance: 50,
          environmental: 30,
          cottage: 500,
          other: [{ label: 'Camping Fee', amount: 100 }],
        },
        travelInfo: {
          estimatedTravelTimeFromNaval: '2–3 hours',
          availableTransportModes: ['Multicab', 'Habal-habal', 'Boat Charter'],
          mobileSignal: 'Weak (Globe/TM only)',
          bestVisitingSeason: 'March to May (dry season)',
          difficulty: 'Moderate',
          estimatedFareFromNaval: 915,
        },
        content: {
          thingsToDo: ['Hilltop Trekking', 'Snorkeling', 'Scuba Diving', 'Sunset Photography', 'Beach Camping'],
          whatToBring: ['Sunscreen', 'Drinking Water', 'Powerbank', 'Cash (PHP)', 'Snorkeling Gear'],
          safetyReminders: ['Wear life vests during boat transit', 'Follow marked trekking trails', 'Dispose of trash properly'],
        },
        packages: [
          { name: 'Day Tour Package', pricePerPerson: 500, duration: 'Full Day', inclusions: ['Boat transfer', 'Guide fee'], isPopular: true },
          { name: 'Overnight Camping Package', pricePerPerson: 850, duration: '2 Days / 1 Night', inclusions: ['Boat transfer', 'Tent space', 'Guide fee'], isPopular: false },
        ],
        gallery: [
          { url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e', caption: 'Sambawan Island Viewpoint', isPrimary: true },
        ],
        verificationStatus: 'published',
        publicationStatus: 'published',
        isFieldVerified: true,
        rating: 4.9,
      },
      { upsert: true, new: true }
    );
    console.log('  ✅ Sambawan Island seeded (Published & Field-Verified).');

    // Agta Beach — Draft / Pending
    await Destination.findOneAndUpdate(
      { slug: 'agta-beach' },
      {
        slug: 'agta-beach',
        name: 'Agta Beach',
        category: 'Beach',
        description: 'A peaceful coastal resort beach in Almeria, Biliran known for sunset views and calm waters.',
        location: { municipality: 'Almeria', province: 'Biliran Province' },
        geoJson: { type: 'Point', coordinates: [124.3789, 11.6167] },
        fees: { entrance: 20, environmental: 10 },
        travelInfo: { estimatedTravelTimeFromNaval: '40 mins', availableTransportModes: ['Habal-habal', 'Multicab'], mobileSignal: 'Good', difficulty: 'Easy', estimatedFareFromNaval: 100 },
        verificationStatus: 'pending',
        publicationStatus: 'draft',
        isFieldVerified: false,
        rating: 4.2,
      },
      { upsert: true, new: true }
    );

    // Tinago Falls — Draft / Pending
    await Destination.findOneAndUpdate(
      { slug: 'tinago-falls' },
      {
        slug: 'tinago-falls',
        name: 'Tinago Falls',
        category: 'Waterfalls',
        description: 'A hidden multi-tier waterfall tucked within lush rainforest in Caibiran.',
        location: { municipality: 'Caibiran', province: 'Biliran Province' },
        geoJson: { type: 'Point', coordinates: [124.5714, 11.5678] },
        fees: { entrance: 30, environmental: 15 },
        travelInfo: { estimatedTravelTimeFromNaval: '60 mins', availableTransportModes: ['Habal-habal', 'Van'], mobileSignal: 'None', difficulty: 'Moderate', estimatedFareFromNaval: 150 },
        verificationStatus: 'pending',
        publicationStatus: 'draft',
        isFieldVerified: false,
        rating: 4.6,
      },
      { upsert: true, new: true }
    );
    console.log('  ✅ Agta Beach & Tinago Falls seeded (Draft / Pending).');

    // ─── 4. Transport Providers ───────────────────────────────────────────────
    console.log('\n4️⃣ Seeding transport providers...');
    const boatProvider = await TransportProvider.findOneAndUpdate(
      { name: 'Kawayan Port Boat Operators Association' },
      {
        name: 'Kawayan Port Boat Operators Association',
        type: 'Boat',
        contactNumber: '+63-917-123-4567',
        serviceArea: ['Kawayan', 'Sambawan Port', 'Sambawan Island'],
        verificationStatus: 'verified',
        isActive: true,
        rating: 4.8,
        ratingCount: 45,
        addedBy: adminUser._id,
      },
      { upsert: true, new: true }
    );

    const multicabProvider = await TransportProvider.findOneAndUpdate(
      { name: 'Naval - Kawayan Transport Cooperative' },
      {
        name: 'Naval - Kawayan Transport Cooperative',
        type: 'Multicab',
        contactNumber: '+63-918-987-6543',
        serviceArea: ['Naval', 'Biliran', 'Kawayan'],
        verificationStatus: 'verified',
        isActive: true,
        rating: 4.5,
        ratingCount: 30,
        addedBy: adminUser._id,
      },
      { upsert: true, new: true }
    );
    console.log('  ✅ Verified transport providers seeded.');

    // ─── 5. Routes (Sambawan Island Options) ──────────────────────────────────
    console.log('\n5️⃣ Seeding routes...');
    const sambawanRouteRecommended = await Route.findOneAndUpdate(
      { routeId: 'sambawan_recommended' },
      {
        routeId: 'sambawan_recommended',
        label: 'Recommended',
        badge: '⭐ Recommended',
        originName: 'Naval',
        destinationId: sambawanDoc._id,
        destinationName: 'Sambawan Island',
        totalFarePHP: 915,
        totalDurationMinutes: 100,
        numberOfTransfers: 2,
        routeType: 'Land + Sea',
        transportModes: ['Multicab', 'Habal-habal', 'Boat Charter'],
        hasSeaTravel: true,
        steps: [
          {
            sequence: 1,
            fromName: 'Naval',
            toName: 'Kawayan',
            transportMode: 'Multicab',
            providerId: multicabProvider._id,
            providerName: multicabProvider.name,
            farePHP: 55,
            fareType: 'per_person',
            durationMinutes: 45,
            fareSource: 'Biliran Tourism Office',
            transferNote: 'Board multicab at Naval terminal',
          },
          {
            sequence: 2,
            fromName: 'Kawayan',
            toName: 'Sambawan Port',
            transportMode: 'Habal-habal',
            farePHP: 60,
            fareType: 'per_person',
            durationMinutes: 25,
            fareSource: 'Biliran Tourism Office',
            transferNote: 'Walk to Sambawan Port departure area',
          },
          {
            sequence: 3,
            fromName: 'Sambawan Port',
            toName: 'Sambawan Island',
            transportMode: 'Boat Charter',
            providerId: boatProvider._id,
            providerName: boatProvider.name,
            farePHP: 800,
            fareType: 'per_charter',
            durationMinutes: 30,
            fareSource: 'Biliran Tourism Office',
            transferNote: 'Shared charter 8–12 passengers',
          },
        ],
        safetyStatus: 'safe',
        isActive: true,
        isAvailable: true,
        tags: ['Sea Travel', 'Island Hopping', 'Popular'],
        note: 'Book charter early — limited slots per day.',
      },
      { upsert: true, new: true }
    );

    const sambawanRouteCheapest = await Route.findOneAndUpdate(
      { routeId: 'sambawan_cheapest' },
      {
        routeId: 'sambawan_cheapest',
        label: 'Budget-Friendly',
        badge: '💸 Cheapest',
        originName: 'Naval',
        destinationId: sambawanDoc._id,
        destinationName: 'Sambawan Island',
        totalFarePHP: 918,
        totalDurationMinutes: 100,
        numberOfTransfers: 3,
        routeType: 'Land + Sea',
        transportModes: ['Jeepney', 'Multicab', 'Habal-habal', 'Boat Charter'],
        hasSeaTravel: true,
        steps: [
          { sequence: 1, fromName: 'Naval', toName: 'Biliran (town)', transportMode: 'Jeepney', farePHP: 28, fareType: 'per_person', durationMinutes: 15, fareSource: 'Biliran Tourism Office' },
          { sequence: 2, fromName: 'Biliran (town)', toName: 'Kawayan', transportMode: 'Multicab', farePHP: 30, fareType: 'per_person', durationMinutes: 30, fareSource: 'Biliran Tourism Office' },
          { sequence: 3, fromName: 'Kawayan', toName: 'Sambawan Port', transportMode: 'Habal-habal', farePHP: 60, fareType: 'per_person', durationMinutes: 25, fareSource: 'Biliran Tourism Office' },
          { sequence: 4, fromName: 'Sambawan Port', toName: 'Sambawan Island', transportMode: 'Boat Charter', providerId: boatProvider._id, providerName: boatProvider.name, farePHP: 800, fareType: 'per_charter', durationMinutes: 30, fareSource: 'Biliran Tourism Office' },
        ],
        safetyStatus: 'safe',
        isActive: true,
        isAvailable: true,
        tags: ['Sea Travel', 'Budget Friendly'],
      },
      { upsert: true, new: true }
    );
    console.log('  ✅ Sambawan Island routes seeded.');

    // Update boat provider supported routes
    boatProvider.supportedRouteIds = [sambawanRouteRecommended._id, sambawanRouteCheapest._id];
    await boatProvider.save();

    // ─── 6. Transport Schedules ───────────────────────────────────────────────
    console.log('\n6️⃣ Seeding transport schedules...');
    await TransportSchedule.findOneAndUpdate(
      { providerId: boatProvider._id, routeId: sambawanRouteRecommended._id },
      {
        providerId: boatProvider._id,
        routeId: sambawanRouteRecommended._id,
        routeStepSequence: 3,
        transportMode: 'Boat Charter',
        departureTimes: ['06:00', '08:00', '10:00', '13:00', '15:00'],
        estimatedDurationMinutes: 30,
        operatingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        isAvailable: true,
        availability: { weatherDependent: true, minimumPassengers: 4, maximumPassengers: 12 },
        notes: 'Departs weather permitting. Cancelled during sea gale warnings.',
      },
      { upsert: true, new: true }
    );
    console.log('  ✅ Transport schedules seeded.');

    // ─── 7. Field Surveys ─────────────────────────────────────────────────────
    console.log('\n7️⃣ Seeding primary field survey record for Sambawan Island...');
    const fieldSurvey = await FieldSurvey.findOneAndUpdate(
      { destinationName: 'Sambawan Island' },
      {
        destinationId: sambawanDoc._id,
        destinationName: 'Sambawan Island',
        surveyDate: new Date('2026-03-15'),
        surveyorTeam: ['BiliRoute Research Team', 'Engr. Lead', 'GIS Researcher'],
        gps: {
          type: 'Point',
          // EXACT [longitude, latitude] ORDER
          coordinates: [124.26429026111757, 11.766384941701004],
        },
        gpsAccuracyMeters: 3.2,
        fees: { entrance: 50, environmental: 30, cottage: 500, other: [{ label: 'Camping', amount: 100 }] },
        transport: {
          modesObserved: ['Multicab', 'Habal-habal', 'Boat Charter'],
          typicalFareFromNaval: 915,
          travelTimeFromNaval: '2–3 hours',
          notes: 'Boat charter at Sambawan Port operates reliably.',
        },
        mobileSignal: { hasSignal: true, networks: ['Globe', 'TM'], strength: 'Weak' },
        safetyNotes: 'Steep hill stairs — exercise care during rainy weather.',
        rawFieldNotes: 'Primary GPS readings recorded at landing area on Maripipi Islet.',
        verificationStatus: 'approved',
        reviewedBy: adminUser.fullName,
        reviewedAt: new Date('2026-03-16'),
        reviewNotes: 'Verified against provincial tourism office registry.',
      },
      { upsert: true, new: true }
    );

    // Link survey ID back to destination
    sambawanDoc.verification.fieldSurveyId = fieldSurvey._id;
    await sambawanDoc.save();
    console.log('  ✅ Primary field survey record seeded and linked to Sambawan Island.');

    // ─── 8. Advisories ────────────────────────────────────────────────────────
    console.log('\n8️⃣ Seeding advisories...');
    await Advisory.findOneAndUpdate(
      { title: 'Normal Sea Conditions — Biliran Island' },
      {
        title: 'Normal Sea Conditions — Biliran Island',
        message: 'Sea travel across Biliran Strait and Maripipi Islets is clear and safe.',
        category: 'Sea Condition',
        severity: 'Info',
        affectedDestinationIds: [sambawanDoc._id],
        affectedRouteIds: [sambawanRouteRecommended._id],
        affectedAreas: ['Kawayan', 'Maripipi', 'Sambawan Island'],
        effectiveFrom: new Date(),
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // +30 days
        isActive: true,
        issuedBy: 'PAGASA & Biliran Tourism Office',
        createdBy: adminUser._id,
      },
      { upsert: true, new: true }
    );
    console.log('  ✅ Travel advisories seeded.');

    console.log('\n==================================================');
    console.log('🎉 DATABASE SEEDING COMPLETED SUCCESSFULLY!');
    console.log('==================================================\n');
    process.exit(0);
  } catch (error) {
    console.error('❌ Seeding failed with error:', error);
    process.exit(1);
  }
};

seedData();
