import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import {
  MembershipStatus,
  Prisma,
  PropertyLifecycleStatus,
  PropertyTransactionType,
  UserRole,
} from '@prisma/client';
import { serializePrisma } from '../../common/utils/prisma-response.util';
import { CreatePropertyDto } from './dto/create-property.dto';
import { UpdatePropertyDto } from './dto/update-property.dto';
import { FilterPropertiesDto } from './dto/filter-property.dto';
import { UpdatePropertyAmenitiesDto } from './dto/update-property-amenities.dto';
import { NearbyPropertiesDto } from './dto/nearby-properties.dto';
import { StorageService } from '../../storage/storage.service';
import { PushNotificationsService } from '../push-notifications/push-notifications.service';
import { SubmitPropertyDto } from './dto/submit-property.dto';

const PROPERTY_TERMS_VERSION = '1.0';

@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    private readonly pushNotifications: PushNotificationsService,
  ) {}

  private marketplaceEnabled(): boolean {
    return process.env.PROPERTY_MARKETPLACE_ENABLED === 'true';
  }

  private async serializePublicProperty(property: any) {
    const serialized = serializePrisma(property) as Record<string, any>;
    // Survey references can expose private title/document identifiers; never return them on public discovery/detail APIs.
    delete serialized.surveyReference;

    // Persisted URLs are legacy-compatible metadata only. Resolve current GCS
    // object keys into fresh URLs at response time so clients never receive an
    // expired signed URL saved during upload.
    if (Array.isArray(serialized.images)) {
      serialized.images = await Promise.all(
        serialized.images.map(async (image: any) => ({
          ...image,
          imageUrl: image.publicId?.startsWith('properties/')
            ? await this.storageService.getPublicMediaDownloadUrl(
                image.publicId,
              )
            : image.imageUrl,
        })),
      );
    }
    if (serialized.videoPublicId?.startsWith('property-videos/')) {
      serialized.videoUrl = await this.storageService.getPublicMediaDownloadUrl(
        serialized.videoPublicId,
      );
    }
    return serialized;
  }

  private validateMarketplaceListing(data: Partial<CreatePropertyDto>): void {
    const type = data.transactionType ?? PropertyTransactionType.RENT;
    // Owners may create unpublished drafts while public marketplace discovery is disabled.
    // Public discovery remains gated by marketplaceEnabled() in the read/query paths.
    if (
      (type === PropertyTransactionType.SALE ||
        type === PropertyTransactionType.SITE_SALE) &&
      !(Number(data.askingPrice) > 0)
    ) {
      throw new BadRequestException(
        'A positive askingPrice is required for sale listings.',
      );
    }
    if (
      (type === PropertyTransactionType.LEASE ||
        type === PropertyTransactionType.SITE_LEASE) &&
      !(Number(data.leaseTermMonths) > 0)
    ) {
      throw new BadRequestException(
        'A positive leaseTermMonths value is required for lease listings.',
      );
    }
    const hasSiteFields = data.landArea != null || data.landAreaUnit != null;
    const hasLeaseFields =
      data.leaseTermMonths != null || data.leaseRenewalTerms != null;
    const hasSaleFields = data.askingPrice != null;

    // Reject contradictory category-specific data rather than silently storing
    // a mixed listing that the UI and search filters may interpret differently.
    if (
      (type === PropertyTransactionType.RENT ||
        type === PropertyTransactionType.SITE_RENT) &&
      (hasLeaseFields || hasSaleFields)
    ) {
      throw new BadRequestException(
        'Rental listings cannot include sale or lease-specific fields.',
      );
    }
    if (type === PropertyTransactionType.RENT && hasSiteFields) {
      throw new BadRequestException(
        'House rental listings cannot include site-specific fields.',
      );
    }
    if (
      type === PropertyTransactionType.SALE &&
      (hasSiteFields || hasLeaseFields)
    ) {
      throw new BadRequestException(
        'Sale listings cannot include site-sale or lease-specific fields.',
      );
    }
    if (
      type === PropertyTransactionType.LEASE &&
      (hasSiteFields || hasSaleFields)
    ) {
      throw new BadRequestException(
        'House lease listings cannot include sale or site-specific fields.',
      );
    }
    if (type === PropertyTransactionType.SITE_LEASE && hasSaleFields) {
      throw new BadRequestException(
        'Site lease listings cannot include sale-specific fields.',
      );
    }
    if (type === PropertyTransactionType.SITE_SALE && hasLeaseFields) {
      throw new BadRequestException(
        'Site-sale listings cannot include lease-specific fields.',
      );
    }
    if (
      type === PropertyTransactionType.SITE_RENT ||
      type === PropertyTransactionType.SITE_LEASE ||
      type === PropertyTransactionType.SITE_SALE
    ) {
      if (!(Number(data.landArea) > 0) || !data.landAreaUnit) {
        throw new BadRequestException(
          'Site listings require a positive landArea and landAreaUnit.',
        );
      }
    }
    if (
      (type === PropertyTransactionType.SITE_RENT ||
        type === PropertyTransactionType.SITE_LEASE) &&
      !(Number(data.price) > 0)
    ) {
      throw new BadRequestException(
        'A positive rent price is required for site rental and lease listings.',
      );
    }
  }

  // ===========================
  // Create Property
  // ===========================

  async create(createPropertyDto: CreatePropertyDto, user: any) {
    this.validateMarketplaceListing(createPropertyDto);
    const { amenityIds, ...propertyData } = createPropertyDto;

    const property = await this.prisma.property.create({
      data: {
        ...propertyData,

        ownerId: user.id,
        isAvailable: false,
        isVerified: false,

        amenities: amenityIds?.length
          ? {
              create: amenityIds.map((amenityId) => ({
                amenity: {
                  connect: {
                    id: amenityId,
                  },
                },
              })),
            }
          : undefined,
      },

      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
          },
        },

        amenities: {
          include: {
            amenity: true,
          },
        },

        reviews: true,

        images: true,
      },
    });

    return {
      success: true,
      message: 'Property created successfully.',
      property: await this.serializePublicProperty(property),
    };
  }

  private buildPropertyWhere(
    filterDto: FilterPropertiesDto,
  ): Prisma.PropertyWhereInput {
    const {
      search,
      city,
      locality,
      pincode,
      propertyType,
      amenities,
      furnishing,
      bedrooms,
      bathrooms,
      minPrice,
      maxPrice,
      minArea,
      maxArea,
      parking,
      petFriendly,
      isAvailable,
      dailyRentEnabled,
      transactionType,
      minDailyRent,
      maxDailyRent,
    } = filterDto;

    const where: Prisma.PropertyWhereInput = { isVerified: true };
    // The rollout flag is enforced server-side; when off, public search can only return rentals.
    if (this.marketplaceEnabled()) {
      if (transactionType) where.transactionType = transactionType;
    } else {
      where.transactionType = PropertyTransactionType.RENT;
    }

    if (search) {
      where.OR = [
        {
          title: {
            contains: search,
            mode: 'insensitive',
          },
        },
        {
          description: {
            contains: search,
            mode: 'insensitive',
          },
        },
        {
          city: {
            contains: search,
            mode: 'insensitive',
          },
        },
        {
          locality: {
            contains: search,
            mode: 'insensitive',
          },
        },
      ];
    }

    if (city) where.city = city;
    if (locality) where.locality = locality;
    if (pincode) where.pincode = pincode;
    if (propertyType) where.propertyType = propertyType;
    if (furnishing) where.furnishing = furnishing;
    if (bedrooms) where.bedrooms = bedrooms;
    if (bathrooms) where.bathrooms = bathrooms;
    if (parking !== undefined) where.parking = parking;
    if (petFriendly !== undefined) where.petFriendly = petFriendly;
    if (isAvailable !== undefined) where.isAvailable = isAvailable;
    if (dailyRentEnabled !== undefined) {
      where.dailyRentEnabled = dailyRentEnabled;
    }

    if (minDailyRent || maxDailyRent) {
      where.dailyRent = {};
      if (minDailyRent) where.dailyRent.gte = minDailyRent;
      if (maxDailyRent) where.dailyRent.lte = maxDailyRent;
    }

    if (minPrice || maxPrice) {
      where.price = {};

      if (minPrice) where.price.gte = minPrice;
      if (maxPrice) where.price.lte = maxPrice;
    }

    if (minArea || maxArea) {
      where.area = {};

      if (minArea) where.area.gte = minArea;
      if (maxArea) where.area.lte = maxArea;
    }

    if (amenities?.length) {
      where.amenities = {
        some: {
          amenityId: {
            in: amenities,
          },
        },
      };
    }

    return where;
  }

  // ===========================
  // Get All Properties
  // ===========================

  async findAll(filterDto: FilterPropertiesDto) {
    const {
      page = 1,
      limit = 10,
      sortBy = 'createdAt',
      order = 'desc',
    } = filterDto;

    const where = this.buildPropertyWhere(filterDto);

    // -----------------------
    // Pagination
    // -----------------------

    const skip = (page - 1) * limit;

    const [properties, total] = await this.prisma.$transaction([
      this.prisma.property.findMany({
        where,

        skip,

        take: limit,

        orderBy: {
          [sortBy]: order,
        },

        include: {
          owner: {
            select: {
              id: true,
              fullName: true,
            },
          },

          images: {
            orderBy: {
              displayOrder: 'asc',
            },
          },

          amenities: {
            include: {
              amenity: true,
            },
          },

          favorites: true,

          reviews: {
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                },
              },
            },
          },
        },
      }),

      this.prisma.property.count({
        where,
      }),
    ]);

    // -----------------------
    // Average Rating
    // -----------------------

    const data = await Promise.all(
      properties.map(async (property) => {
        const totalRating = property.reviews.reduce(
          (sum, review) => sum + review.rating,
          0,
        );

        const averageRating =
          property.reviews.length > 0
            ? Number((totalRating / property.reviews.length).toFixed(1))
            : 0;

        return {
          ...(await this.serializePublicProperty(property)),
          averageRating,
          totalReviews: property.reviews.length,
        };
      }),
    );

    return {
      success: true,

      data,

      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // ===========================
  // Home Screen
  // ===========================

  async home() {
    const [featured, latest, mostFavorited, topRated, popularLocalities] =
      await Promise.all([
        // Featured Properties
        this.prisma.property.findMany({
          where: {
            isAvailable: true,
            isVerified: true,
            transactionType: PropertyTransactionType.RENT,
          },
          take: 10,
          orderBy: {
            createdAt: 'desc',
          },
          include: {
            images: {
              orderBy: {
                displayOrder: 'asc',
              },
              take: 1,
            },
            owner: {
              select: {
                id: true,
                fullName: true,
              },
            },
          },
        }),

        // Latest Properties
        this.prisma.property.findMany({
          where: {
            isAvailable: true,
            isVerified: true,
            ...(this.marketplaceEnabled()
              ? {}
              : { transactionType: PropertyTransactionType.RENT }),
          },
          take: 10,
          orderBy: {
            createdAt: 'desc',
          },
          include: {
            images: {
              orderBy: {
                displayOrder: 'asc',
              },
              take: 1,
            },
          },
        }),

        // Most Favorited
        this.prisma.property.findMany({
          where: {
            isAvailable: true,
            isVerified: true,
            ...(this.marketplaceEnabled()
              ? {}
              : { transactionType: PropertyTransactionType.RENT }),
          },
          take: 10,
          orderBy: {
            favorites: {
              _count: 'desc',
            },
          },
          include: {
            images: {
              take: 1,
            },
            _count: {
              select: {
                favorites: true,
              },
            },
          },
        }),

        // Top Rated
        this.prisma.property.findMany({
          where: {
            isAvailable: true,
            isVerified: true,
            ...(this.marketplaceEnabled()
              ? {}
              : { transactionType: PropertyTransactionType.RENT }),
          },
          take: 10,
          include: {
            images: {
              take: 1,
            },
            reviews: true,
          },
        }),

        // Popular Localities
        this.prisma.property.groupBy({
          by: ['city', 'locality'],
          where: {
            isAvailable: true,
            isVerified: true,
            ...(this.marketplaceEnabled()
              ? {}
              : { transactionType: PropertyTransactionType.RENT }),
          },
          _count: {
            id: true,
          },
          orderBy: {
            _count: {
              id: 'desc',
            },
          },
          take: 10,
        }),
      ]);

    const topRatedProperties = await Promise.all(
      topRated.map(async (property) => {
        const totalRating = property.reviews.reduce(
          (sum, review) => sum + review.rating,
          0,
        );

        const averageRating =
          property.reviews.length > 0
            ? Number((totalRating / property.reviews.length).toFixed(1))
            : 0;

        return {
          ...(await this.serializePublicProperty(property)),
          averageRating,
          totalReviews: property.reviews.length,
        };
      }),
    );
    topRatedProperties.sort((a, b) => b.averageRating - a.averageRating);

    return {
      success: true,

      featured: await Promise.all(
        featured.map((p) => this.serializePublicProperty(p)),
      ),

      latest: await Promise.all(
        latest.map((p) => this.serializePublicProperty(p)),
      ),

      mostFavorited: await Promise.all(
        mostFavorited.map(async (p) => ({
          ...(await this.serializePublicProperty(p)),
          favorites: p._count.favorites,
        })),
      ),

      topRated: topRatedProperties,

      popularLocalities,
    };
  }

  // ===========================
  // Owner - My Properties
  // ===========================

  async findMyProperties(user: any) {
    const properties = await this.prisma.property.findMany({
      where: {
        ownerId: user.id,
      },

      orderBy: {
        createdAt: 'desc',
      },

      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
          },
        },

        images: {
          orderBy: {
            displayOrder: 'asc',
          },
        },

        amenities: {
          include: {
            amenity: true,
          },
        },

        favorites: true,

        reviews: {
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
              },
            },
          },
        },
      },
    });

    const data = await Promise.all(
      properties.map(async (property) => {
        const totalRating = property.reviews.reduce(
          (sum, review) => sum + review.rating,
          0,
        );

        const averageRating =
          property.reviews.length > 0
            ? Number((totalRating / property.reviews.length).toFixed(1))
            : 0;

        return {
          ...(await this.serializePublicProperty(property)),
          averageRating,
          totalReviews: property.reviews.length,
        };
      }),
    );

    return {
      success: true,
      total: data.length,
      data,
    };
  }

  /// ===========================
  // Nearby Properties
  // ===========================

  async findNearby(query: NearbyPropertiesDto) {
    const { latitude, longitude, radius = 5 } = query;
    const latDelta = radius / 111;
    const longitudeScale = Math.max(Math.cos((latitude * Math.PI) / 180), 0.1);
    const lngDelta = radius / (111 * longitudeScale);

    const minLatitude = Math.max(-90, latitude - latDelta);
    const maxLatitude = Math.min(90, latitude + latDelta);
    const minLongitude = Math.max(-180, longitude - lngDelta);
    const maxLongitude = Math.min(180, longitude + lngDelta);

    const properties = await this.prisma.property.findMany({
      where: {
        isAvailable: true,
        isVerified: true,
        ...(this.marketplaceEnabled()
          ? {}
          : { transactionType: PropertyTransactionType.RENT }),
        latitude: {
          gte: minLatitude,
          lte: maxLatitude,
        },
        longitude: {
          gte: minLongitude,
          lte: maxLongitude,
        },
      },
      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
          },
        },
        images: {
          orderBy: {
            displayOrder: 'asc',
          },
          take: 1,
        },
        amenities: {
          include: {
            amenity: true,
          },
        },
        reviews: {
          select: {
            rating: true,
          },
        },
      },
    });

    const nearby = (
      await Promise.all(
        properties.map(async (property) => {
          const lat = Number(property.latitude);
          const lng = Number(property.longitude);
          const distance = this.calculateDistance(
            latitude,
            longitude,
            lat,
            lng,
          );

          return {
            ...(await this.serializePublicProperty(property)),
            distance: Number(distance.toFixed(2)),
            averageRating:
              property.reviews.length === 0
                ? 0
                : Number(
                    (
                      property.reviews.reduce(
                        (sum, review) => sum + review.rating,
                        0,
                      ) / property.reviews.length
                    ).toFixed(1),
                  ),
            totalReviews: property.reviews.length,
          };
        }),
      )
    )
      .filter((property) => property.distance <= radius)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 100);

    return {
      success: true,
      total: nearby.length,
      radius,
      data: nearby,
    };
  }
  // ===========================
  // Get Property By Id
  // ===========================

  async findOne(id: string, user?: { id: string; role: UserRole }) {
    const property = await this.prisma.property.findUnique({
      where: {
        id,
      },

      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
          },
        },

        amenities: {
          include: {
            amenity: true,
          },
        },

        images: {
          orderBy: {
            displayOrder: 'asc',
          },
        },

        reviews: {
          select: {
            rating: true,
          },
        },

        _count: {
          select: {
            favorites: true,
          },
        },

        socialMediaPosts: {
          where: {
            platform: 'YOUTUBE',
            status: 'PUBLISHED',
            externalId: { not: null },
          },
          select: {
            externalId: true,
            publishedAt: true,
          },
          orderBy: {
            publishedAt: 'desc',
          },
          take: 1,
        },
      },
    });

    if (!property) {
      throw new NotFoundException('Property not found.');
    }

    // Ownership, not the OWNER role, grants access to a user's own
    // private draft/submitted listing. New owners are promoted only after
    // their first listing is approved.
    const isOwnerOrAdmin =
      !!user &&
      (user.role === UserRole.ADMIN || property.ownerId === user.id);

    if (
      !this.marketplaceEnabled() &&
      property.transactionType !== PropertyTransactionType.RENT &&
      !isOwnerOrAdmin
    ) {
      throw new NotFoundException('Property not found.');
    }

    const isPublicListing =
      property.isVerified === true && property.isAvailable === true;

    if (!isPublicListing && !isOwnerOrAdmin) {
      throw new NotFoundException('Property not found.');
    }

    const totalReviews = property.reviews.length;
    const averageRating = totalReviews
      ? Number(
          (
            property.reviews.reduce((sum, review) => sum + review.rating, 0) /
            totalReviews
          ).toFixed(1),
        )
      : 0;

    return {
      success: true,
      property: {
        ...(await this.serializePublicProperty(property)),
        views: property.viewCount,
        totalViews: property.viewCount,
        averageRating,
        totalReviews,
        youtubeReelUrl: property.socialMediaPosts[0]?.externalId
          ? `https://www.youtube.com/watch?v=${property.socialMediaPosts[0].externalId}`
          : null,
      },
    };
  }

  async getOwnerContact(id: string, user: { id: string; role: UserRole }) {
    const property = await this.prisma.property.findUnique({
      where: { id },
      select: {
        id: true,
        ownerId: true,
        isVerified: true,
        isAvailable: true,
        transactionType: true,
        owner: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
          },
        },
      },
    });

    if (!property) {
      throw new NotFoundException('Property not found.');
    }

    const canViewWithoutMembership =
      user.role === UserRole.ADMIN || property.ownerId === user.id;
    const isPublicListing =
      property.isVerified === true && property.isAvailable === true;

    if (
      !canViewWithoutMembership &&
      (!isPublicListing ||
        (!this.marketplaceEnabled() &&
          property.transactionType !== PropertyTransactionType.RENT))
    ) {
      throw new NotFoundException('Property not found.');
    }

    if (!canViewWithoutMembership) {
      const now = new Date();
      const membership = await this.prisma.membership.findFirst({
        where: {
          userId: user.id,
          status: MembershipStatus.ACTIVE,
          startDate: { lte: now },
          endDate: { gte: now },
        },
        select: { id: true },
      });

      if (!membership) {
        throw new ForbiddenException(
          'An active premium membership is required to view owner contact details.',
        );
      }
    }

    return {
      success: true,
      data: property.owner,
    };
  }

  async recordView(id: string, user: { id: string; role: UserRole }) {
    const property = await this.prisma.property.findUnique({
      where: { id },
      select: {
        id: true,
        ownerId: true,
        viewCount: true,
        isVerified: true,
        isAvailable: true,
        transactionType: true,
      },
    });
    if (
      !property ||
      property.isVerified !== true ||
      property.isAvailable !== true ||
      (!this.marketplaceEnabled() &&
        property.transactionType !== PropertyTransactionType.RENT)
    ) {
      throw new NotFoundException('Property not found.');
    }
    if (user.role !== UserRole.USER || property.ownerId === user.id) {
      return { views: property.viewCount, counted: false };
    }
    const updated = await this.prisma.property.update({
      where: { id },
      data: { viewCount: { increment: 1 } },
      select: { viewCount: true },
    });
    return { views: updated.viewCount, counted: true };
  }

  // ===========================
  // Similar Properties
  // ===========================

  async findSimilar(id: string) {
    const property = await this.prisma.property.findUnique({
      where: {
        id,
      },
    });

    if (!property) {
      throw new NotFoundException('Property not found.');
    }

    const similar = await this.prisma.property.findMany({
      where: {
        id: {
          not: id,
        },

        isAvailable: true,
        isVerified: true,
        ...(this.marketplaceEnabled()
          ? {}
          : { transactionType: PropertyTransactionType.RENT }),

        city: property.city,

        propertyType: property.propertyType,

        OR: [
          {
            locality: property.locality,
          },
          {
            bedrooms: property.bedrooms,
          },
        ],
      },

      take: 10,

      orderBy: {
        createdAt: 'desc',
      },

      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
          },
        },

        images: {
          orderBy: {
            displayOrder: 'asc',
          },
          take: 1,
        },

        amenities: {
          include: {
            amenity: true,
          },
        },

        reviews: true,

        favorites: true,
      },
    });

    const data = await Promise.all(
      similar.map(async (property) => {
        const totalRating = property.reviews.reduce(
          (sum, review) => sum + review.rating,
          0,
        );

        const averageRating =
          property.reviews.length > 0
            ? Number((totalRating / property.reviews.length).toFixed(1))
            : 0;

        return {
          ...(await this.serializePublicProperty(property)),
          averageRating,
          totalReviews: property.reviews.length,
          totalFavorites: property.favorites.length,
        };
      }),
    );

    return {
      success: true,
      total: data.length,
      data,
    };
  }

  // ===========================
  // Update Property
  // ===========================

  async update(id: string, updatePropertyDto: UpdatePropertyDto, user: any) {
    const property = await this.prisma.property.findUnique({
      where: {
        id,
      },

      include: {
        amenities: true,
      },
    });

    if (!property) {
      throw new NotFoundException('Property not found.');
    }

    if (property.ownerId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'You are not allowed to update this property.',
      );
    }

    const nextTransactionType =
      updatePropertyDto.transactionType ?? property.transactionType;
    const categoryChanged = nextTransactionType !== property.transactionType;
    this.validateMarketplaceListing({
      transactionType: nextTransactionType,
      price: categoryChanged
        ? updatePropertyDto.price
        : (updatePropertyDto.price ?? Number(property.price)),
      // When changing category, validate the new category's submitted fields,
      // not stale fields from the previous category. Required fields must be
      // supplied again and the write below clears fields that no longer apply.
      askingPrice: categoryChanged
        ? updatePropertyDto.askingPrice
        : (updatePropertyDto.askingPrice ??
          (property.askingPrice == null
            ? undefined
            : Number(property.askingPrice))),
      leaseTermMonths: categoryChanged
        ? updatePropertyDto.leaseTermMonths
        : (updatePropertyDto.leaseTermMonths ??
          property.leaseTermMonths ??
          undefined),
      leaseRenewalTerms: categoryChanged
        ? updatePropertyDto.leaseRenewalTerms
        : (updatePropertyDto.leaseRenewalTerms ??
          property.leaseRenewalTerms ??
          undefined),
      landArea: categoryChanged
        ? updatePropertyDto.landArea
        : (updatePropertyDto.landArea ?? property.landArea ?? undefined),
      landAreaUnit: categoryChanged
        ? updatePropertyDto.landAreaUnit
        : (updatePropertyDto.landAreaUnit ??
          property.landAreaUnit ??
          undefined),
    });
    const { amenityIds, ...propertyData } = updatePropertyDto;
    const resetCategoryFields = categoryChanged
      ? nextTransactionType === PropertyTransactionType.RENT
        ? {
            askingPrice: null,
            priceNegotiable: false,
            leaseTermMonths: null,
            leaseRenewalTerms: null,
            landArea: null,
            landAreaUnit: null,
          }
        : nextTransactionType === PropertyTransactionType.SALE
          ? {
              leaseTermMonths: null,
              leaseRenewalTerms: null,
              landArea: null,
              landAreaUnit: null,
            }
          : nextTransactionType === PropertyTransactionType.LEASE
            ? {
                askingPrice: null,
                priceNegotiable: false,
                landArea: null,
                landAreaUnit: null,
              }
            : nextTransactionType === PropertyTransactionType.SITE_RENT
              ? {
                  askingPrice: null,
                  priceNegotiable: false,
                  leaseTermMonths: null,
                  leaseRenewalTerms: null,
                }
              : nextTransactionType === PropertyTransactionType.SITE_LEASE
                ? { askingPrice: null, priceNegotiable: false }
                : { leaseTermMonths: null, leaseRenewalTerms: null }
      : {};

    // Owners may not make an unverified property publicly available. Admin
    // verification remains the authority for publishing a new listing.
    if (
      propertyData.isAvailable === true &&
      !property.isVerified &&
      user.role !== UserRole.ADMIN
    ) {
      throw new ForbiddenException(
        'Property must be verified by an admin before it can be marked available.',
      );
    }

    const updatedProperty = await this.prisma.property.update({
      where: {
        id,
      },

      data: {
        ...propertyData,
        ...resetCategoryFields,
        // Every owner edit requires a fresh admin review before the listing
        // becomes public again. Admin edits preserve the approval state.
        ...(user.role !== UserRole.ADMIN
          ? {
              isVerified: false,
              isAvailable: false,
              lifecycleStatus: PropertyLifecycleStatus.DRAFT,
            }
          : {}),

        amenities:
          amenityIds !== undefined
            ? {
                deleteMany: {},

                create: amenityIds.map((amenityId) => ({
                  amenity: {
                    connect: {
                      id: amenityId,
                    },
                  },
                })),
              }
            : undefined,
      },

      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
          },
        },

        amenities: {
          include: {
            amenity: true,
          },
        },

        images: {
          orderBy: {
            displayOrder: 'asc',
          },
        },
      },
    });

    return {
      success: true,
      message: 'Property updated successfully.',
      property: await this.serializePublicProperty(updatedProperty),
    };
  }

  // ===========================
  // Submit Property for admin verification
  // ===========================

  async submit(id: string, user: any, dto: SubmitPropertyDto) {
    if (dto?.accepted !== true) {
      throw new BadRequestException(
        'You must accept the Terms & Conditions before submitting.',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const property = await tx.property.findUnique({ where: { id } });
      if (!property) throw new NotFoundException('Property not found.');
      if (property.ownerId !== user.id)
        throw new ForbiddenException(
          'You are not allowed to submit this property.',
        );
      if (property.lifecycleStatus !== PropertyLifecycleStatus.DRAFT) {
        throw new ForbiddenException('Only draft properties can be submitted.');
      }
      const imageCount = await tx.propertyImage.count({
        where: { propertyId: id },
      });
      if (imageCount < 1) {
        throw new BadRequestException(
          'Upload at least one property photo before submitting.',
        );
      }
      await tx.propertyTermsAcceptance.create({
        data: {
          propertyId: id,
          ownerId: user.id,
          termsVersion: PROPERTY_TERMS_VERSION,
        },
      });
      const updatedProperty = await tx.property.update({
        where: { id },
        data: {
          lifecycleStatus: PropertyLifecycleStatus.SUBMITTED,
          isVerified: false,
          isAvailable: false,
        },
      });
      await this.pushNotifications.sendToAdmins(
        `property-submission:${updatedProperty.id}:${updatedProperty.updatedAt.toISOString()}`,
        'Property approval required',
        `"${updatedProperty.title}" was submitted for verification (${updatedProperty.transactionType.replace(/_/g, ' ')}).`,
        {
          screen: 'admin_properties',
          propertyId: updatedProperty.id,
          ownerId: updatedProperty.ownerId,
          event: 'PROPERTY_SUBMITTED',
        },
        tx,
      );
      return {
        success: true,
        message: 'Property submitted successfully.',
        property: serializePrisma(updatedProperty),
      };
    });
  }

  // ===========================
  // Update Property Amenities
  // ===========================

  async updateAmenities(
    propertyId: string,
    dto: UpdatePropertyAmenitiesDto,
    user: any,
  ) {
    const property = await this.prisma.property.findUnique({
      where: {
        id: propertyId,
      },
    });

    if (!property) {
      throw new NotFoundException('Property not found.');
    }

    const userId = user.id ?? user.sub;

    if (property.ownerId !== userId) {
      throw new ForbiddenException(
        'You are not allowed to update this property.',
      );
    }

    await this.prisma.propertyAmenity.deleteMany({
      where: {
        propertyId,
      },
    });

    if (dto.amenityIds.length > 0) {
      await this.prisma.propertyAmenity.createMany({
        data: dto.amenityIds.map((amenityId) => ({
          propertyId,
          amenityId,
        })),
        skipDuplicates: true,
      });
    }

    const updatedProperty = await this.prisma.property.findUnique({
      where: {
        id: propertyId,
      },
      include: {
        amenities: {
          include: {
            amenity: true,
          },
        },
      },
    });

    return serializePrisma(updatedProperty);
  }

  // ===========================
  // Distance Calculator
  // ===========================

  private calculateDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 6371;

    const dLat = this.toRadians(lat2 - lat1);
    const dLon = this.toRadians(lon2 - lon1);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRadians(lat1)) *
        Math.cos(this.toRadians(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  }

  private toRadians(value: number): number {
    return (value * Math.PI) / 180;
  }

  // ===========================
  // Delete Property
  // ===========================

  async remove(id: string, user: any) {
    const property = await this.prisma.property.findUnique({
      where: { id },
      include: {
        images: {
          select: { publicId: true },
        },
      },
    });

    if (!property) {
      throw new NotFoundException('Property not found.');
    }

    if (property.ownerId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'You are not allowed to delete this property.',
      );
    }

    const storageIds = [
      ...property.images
        .map((image) => image.publicId)
        .filter((publicId): publicId is string => Boolean(publicId)),
      ...(property.videoPublicId ? [property.videoPublicId] : []),
    ];

    // Remove the database record and its cascading media references first.
    // Object cleanup is best-effort afterward: a storage outage must not leave
    // a live property record whose media has already been partially deleted.
    // Failed object deletions become unreferenced candidates for the guarded
    // storage reconciliation workflow.
    await this.prisma.property.delete({
      where: { id },
    });

    await Promise.all(
      storageIds.map((publicId) =>
        this.storageService.deleteImage(publicId).catch((error) => {
          console.warn(
            'Property media cleanup deferred for an unreferenced object.',
            error instanceof Error ? error.name : 'unknown',
          );
        }),
      ),
    );

    return {
      success: true,
      message: 'Property archived successfully.',
    };
  }
}
