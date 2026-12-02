import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:image_picker/image_picker.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:video_compress/video_compress.dart';

import '../../../../l10n/app_localizations.dart';
import '../../../../core/network/dio_provider.dart';
import '../../../maps/models/location_model.dart';
import '../../../maps/presentation/pages/map_picker_page.dart';
import '../../../maps/providers/maps_provider.dart';
import '../../data/api/property_image_api.dart';
import '../../data/api/property_video_api.dart';
import '../../data/models/owner_property_model.dart';
import '../../providers/owner_provider.dart';
import '../widgets/sectioned_property_image_picker.dart';

class EditPropertyPage extends ConsumerStatefulWidget {
  const EditPropertyPage({super.key, required this.property});

  final OwnerPropertyModel property;

  @override
  ConsumerState<EditPropertyPage> createState() => _EditPropertyPageState();
}

class _EditPropertyPageState extends ConsumerState<EditPropertyPage> {
  final _formKey = GlobalKey<FormState>();

  late final TextEditingController titleController;
  late final TextEditingController descriptionController;
  late final TextEditingController rentController;
  late final TextEditingController dailyRentController;
  late final TextEditingController securityDepositController;
  late final TextEditingController addressController;
  late final TextEditingController localityController;
  late final TextEditingController landmarkController;
  late final TextEditingController cityController;
  late final TextEditingController stateController;
  late final TextEditingController countryController;
  late final TextEditingController pincodeController;
  late final TextEditingController bedroomsController;
  late final TextEditingController bathroomsController;
  late final TextEditingController balconiesController;
  late final TextEditingController floorController;
  late final TextEditingController totalFloorsController;
  late final TextEditingController areaController;
  late String areaUnit;
  static const areaUnits = <String, String>{
    'sq_ft': 'Sq. ft.',
    'sq_yards': 'Sq. yards',
    'sq_meters': 'Sq. metres',
    'acres': 'Acres',
    'cents': 'Cents',
  };

  late String propertyType;
  late String furnishing;
  late bool parking;
  late bool petFriendly;
  late bool isAvailable;
  late bool dailyRentEnabled;

  bool loading = false;
  bool termsAccepted = false;
  bool imagesLoading = true;
  bool imagesLoadFailed = false;
  bool videoLoading = false;
  double videoCompressionProgress = 0;
  bool detailsLoading = true;
  bool amenitiesLoading = true;
  String? amenitiesError;
  List<Map<String, dynamic>> amenities = const [];
  final Set<String> selectedAmenityIds = {};
  late String videoUrl;
  LocationModel? selectedLocation;
  Map<String, List<XFile>> newImagesBySection = const {};
  Map<String, List<PropertyImageRecord>> existingImagesBySection = const {};

  @override
  void initState() {
    super.initState();
    final property = widget.property;

    titleController = TextEditingController(text: property.title);
    descriptionController = TextEditingController(text: property.description);
    rentController = TextEditingController(text: property.rent.toString());
    dailyRentController = TextEditingController(
      text: property.dailyRent?.toString() ?? '',
    );
    securityDepositController = TextEditingController(
      text: property.securityDeposit.toString(),
    );
    addressController = TextEditingController(text: property.address);
    localityController = TextEditingController(text: property.locality);
    landmarkController = TextEditingController(text: property.landmark);
    cityController = TextEditingController(text: property.city);
    stateController = TextEditingController(text: property.stateName);
    countryController = TextEditingController(text: property.country);
    pincodeController = TextEditingController(text: property.pincode);
    bedroomsController = TextEditingController(
      text: property.bedrooms.toString(),
    );
    bathroomsController = TextEditingController(
      text: property.bathrooms.toString(),
    );
    balconiesController = TextEditingController(
      text: property.balconies.toString(),
    );
    floorController = TextEditingController(text: property.floor.toString());
    totalFloorsController = TextEditingController(
      text: property.totalFloors.toString(),
    );
    areaController = TextEditingController(text: property.area.toString());
    areaUnit = areaUnits.containsKey(property.landAreaUnit)
        ? property.landAreaUnit!
        : 'sq_ft';

    propertyType = _displayPropertyType(property.propertyType);
    furnishing = _displayFurnishing(property.furnishing);
    parking = property.parking;
    petFriendly = property.petFriendly;
    isAvailable = property.isAvailable;
    dailyRentEnabled = property.dailyRentEnabled;
    videoUrl = property.videoUrl;

    if (property.latitude != null && property.longitude != null) {
      selectedLocation = LocationModel(
        latitude: property.latitude!,
        longitude: property.longitude!,
        address: property.address,
        city: property.city,
        state: property.stateName,
        country: property.country,
        postalCode: property.pincode,
      );
    }

    WidgetsBinding.instance.addPostFrameCallback((_) {
      _loadFullProperty();
      _loadImages();
      _loadAmenities();
    });
  }

  Future<void> _loadFullProperty() async {
    try {
      final property = await ref
          .read(ownerRepositoryProvider)
          .getProperty(widget.property.id);
      if (!mounted) return;
      setState(() {
        descriptionController.text = property.description;
        rentController.text = property.rent.toString();
        dailyRentController.text = property.dailyRent?.toString() ?? '';
        securityDepositController.text = property.securityDeposit.toString();
        addressController.text = property.address;
        localityController.text = property.locality;
        landmarkController.text = property.landmark;
        cityController.text = property.city;
        stateController.text = property.stateName;
        countryController.text = property.country;
        pincodeController.text = property.pincode;
        bedroomsController.text = property.bedrooms.toString();
        bathroomsController.text = property.bathrooms.toString();
        balconiesController.text = property.balconies.toString();
        floorController.text = property.floor.toString();
        totalFloorsController.text = property.totalFloors.toString();
        areaController.text = property.area.toString();
        areaUnit = areaUnits.containsKey(property.landAreaUnit)
            ? property.landAreaUnit!
            : 'sq_ft';
        propertyType = _displayPropertyType(property.propertyType);
        furnishing = _displayFurnishing(property.furnishing);
        parking = property.parking;
        petFriendly = property.petFriendly;
        isAvailable = property.isAvailable;
        dailyRentEnabled = property.dailyRentEnabled;
        videoUrl = property.videoUrl;
        if (property.latitude != null && property.longitude != null) {
          selectedLocation = LocationModel(
            latitude: property.latitude!,
            longitude: property.longitude!,
            address: property.address,
            locality: property.locality,
            city: property.city,
            state: property.stateName,
            country: property.country,
            postalCode: property.pincode,
          );
        }
        detailsLoading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() => detailsLoading = false);
        _showError('Could not load the latest property details.');
      }
    }
  }

  String _displayPropertyType(String value) {
    switch (value.trim().toUpperCase()) {
      case 'HOUSE':
      case 'INDEPENDENT HOUSE':
        return 'House';
      case 'VILLA':
        return 'Villa';
      case 'STUDIO':
        return 'Studio';
      case 'ROOM':
        return 'Room';
      case 'PG':
        return 'PG';
      default:
        return 'Apartment';
    }
  }

  String _displayFurnishing(String value) {
    switch (value.trim().toUpperCase()) {
      case 'UNFURNISHED':
        return 'Unfurnished';
      case 'FULLY_FURNISHED':
      case 'FULLY FURNISHED':
        return 'Fully Furnished';
      default:
        return 'Semi Furnished';
    }
  }

  Future<void> _loadAmenities() async {
    try {
      final response = await ref.read(dioProvider).get('/amenities');
      dynamic value = response.data;
      while (value is Map && value.containsKey('data')) value = value['data'];
      if (value is Map && value['amenities'] is List)
        value = value['amenities'];
      if (value is! List)
        throw const FormatException('Unexpected amenities response.');
      final items = value
          .whereType<Map>()
          .map(Map<String, dynamic>.from)
          .where((a) => a['id'] != null)
          .toList();
      final selectedNames = widget.property.amenities
          .map((name) => name.trim().toLowerCase())
          .toSet();
      if (!mounted) return;
      setState(() {
        amenities = items;
        selectedAmenityIds
          ..clear()
          ..addAll(
            items
                .where(
                  (a) => selectedNames.contains(
                    a['name']?.toString().trim().toLowerCase(),
                  ),
                )
                .map((a) => a['id'].toString()),
          );
        amenitiesLoading = false;
        amenitiesError = null;
      });
    } catch (_) {
      if (mounted)
        setState(() {
          amenitiesLoading = false;
          amenitiesError = 'Amenities could not be loaded.';
        });
    }
  }

  Future<void> _loadImages() async {
    if (mounted) {
      setState(() {
        imagesLoading = true;
        imagesLoadFailed = false;
      });
    }

    try {
      final images = await PropertyImageApi(
        ref.read(dioProvider),
      ).getImages(widget.property.id);

      final grouped = <String, List<PropertyImageRecord>>{};
      for (final image in images) {
        grouped.putIfAbsent(image.section, () => []).add(image);
      }

      if (mounted) {
        setState(() {
          existingImagesBySection = grouped;
          imagesLoading = false;
          imagesLoadFailed = false;
        });
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          imagesLoading = false;
          imagesLoadFailed = true;
        });
        _showError('${context.tr('loadPhotosFailed')}: $error');
      }
    }
  }

  void _applyLocation(LocationModel location) {
    setState(() {
      selectedLocation = location;
      if (location.address.isNotEmpty)
        addressController.text = location.address;
      if (location.locality.isNotEmpty)
        localityController.text = location.locality;
      if (location.city.isNotEmpty) cityController.text = location.city;
      if (location.state.isNotEmpty) stateController.text = location.state;
      if (location.country.isNotEmpty)
        countryController.text = location.country;
      if (location.postalCode.isNotEmpty) {
        pincodeController.text = location.postalCode;
      }
    });
  }

  Future<void> _useCurrentLocation() async {
    final provider = ref.read(mapsProvider);
    await provider.fetchCurrentLocation();
    if (!mounted) return;

    final location = provider.selectedLocation;
    if (location == null) {
      _showError(context.tr('currentLocationUnavailable'));
      return;
    }
    _applyLocation(location);
  }

  Future<void> _pickLocation() async {
    final location = await Navigator.of(context).push<LocationModel>(
      MaterialPageRoute(builder: (_) => const MapPickerPage()),
    );
    if (location != null && mounted) _applyLocation(location);
  }

  Future<void> _pickAndUploadVideo() async {
    final video = await FilePicker.pickFile(
      type: FileType.custom,
      allowedExtensions: const ['mp4', 'mov', 'm4v'],
    );
    if (video == null || !mounted) return;

    if (video.path == null) {
      _showError('The selected video is not available as a local file.');
      return;
    }
    final localVideo = File(video.path!);
    final originalBytes = await localVideo.length();

    setState(() {
      videoLoading = true;
      videoCompressionProgress = 0;
    });
    final subscription = VideoCompress.compressProgress$.subscribe((progress) {
      if (mounted) {
        setState(
          () => videoCompressionProgress = progress.clamp(0, 100).toDouble(),
        );
      }
    });
    try {
      final info = await VideoCompress.compressVideo(
        localVideo.path,
        quality: VideoQuality.Res1280x720Quality,
        deleteOrigin: false,
        includeAudio: true,
        frameRate: 30,
      );
      final compressedVideo = info?.file;
      if (compressedVideo == null || !await compressedVideo.exists()) {
        throw const FormatException('Unable to compress the selected video.');
      }
      final compressedBytes = await compressedVideo.length();
      if (compressedBytes > 100 * 1024 * 1024) {
        throw const FormatException(
          'Compressed video is still larger than 100 MB. Please use a shorter video.',
        );
      }

      final url = await PropertyVideoApi(
        ref.read(dioProvider),
      ).uploadVideo(propertyId: widget.property.id, video: compressedVideo);
      if (!mounted) return;
      setState(() => videoUrl = url);
      final before = (originalBytes / (1024 * 1024)).toStringAsFixed(1);
      final after = (compressedBytes / (1024 * 1024)).toStringAsFixed(1);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Property video uploaded successfully ($before MB → $after MB).',
          ),
        ),
      );
    } on FormatException catch (error) {
      if (mounted) _showError(error.message);
    } catch (error) {
      if (mounted)
        _showError(
          'Video upload failed: ${error.toString().replaceFirst('Exception: ', '')}',
        );
    } finally {
      subscription.unsubscribe();
      if (mounted)
        setState(() {
          videoLoading = false;
          videoCompressionProgress = 0;
        });
    }
  }

  Future<void> _deleteVideo() async {
    setState(() => videoLoading = true);
    try {
      await PropertyVideoApi(
        ref.read(dioProvider),
      ).deleteVideo(widget.property.id);
      if (!mounted) return;
      setState(() => videoUrl = '');
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Property video deleted.')));
    } catch (_) {
      if (mounted) _showError('Could not delete the property video.');
    } finally {
      if (mounted) setState(() => videoLoading = false);
    }
  }

  Future<void> _deleteExistingImage(PropertyImageRecord image) async {
    try {
      await PropertyImageApi(
        ref.read(dioProvider),
      ).deleteImage(propertyId: widget.property.id, imageId: image.id);
    } catch (error) {
      if (mounted) _showError('${context.tr('deletePhotoFailed')}: $error');
      rethrow;
    }
  }

  Future<void> _updateProperty() async {
    if (!_formKey.currentState!.validate()) return;

    final rent = double.tryParse(rentController.text.trim());
    final dailyRent = double.tryParse(dailyRentController.text.trim());
    final securityDeposit = double.tryParse(
      securityDepositController.text.trim(),
    );
    final bedrooms = int.tryParse(bedroomsController.text.trim());
    final bathrooms = int.tryParse(bathroomsController.text.trim());
    final balconies = int.tryParse(balconiesController.text.trim());
    final floor = int.tryParse(floorController.text.trim());
    final totalFloors = int.tryParse(totalFloorsController.text.trim());
    final area = double.tryParse(areaController.text.trim());

    if (rent == null ||
        (dailyRentEnabled && dailyRent == null) ||
        securityDeposit == null ||
        bedrooms == null ||
        bathrooms == null ||
        balconies == null ||
        floor == null ||
        totalFloors == null ||
        area == null) {
      _showError(context.tr('validNumericDetails'));
      return;
    }

    setState(() => loading = true);
    final source = widget.property;
    final updated = OwnerPropertyModel(
      id: source.id,
      title: titleController.text.trim(),
      description: descriptionController.text.trim(),
      address: addressController.text.trim(),
      city: cityController.text.trim(),
      stateName: stateController.text.trim(),
      country: countryController.text.trim(),
      pincode: pincodeController.text.trim(),
      locality: localityController.text.trim(),
      landmark: landmarkController.text.trim(),
      latitude: selectedLocation?.latitude,
      longitude: selectedLocation?.longitude,
      rent: rent,
      dailyRentEnabled: dailyRentEnabled,
      dailyRent: dailyRent,
      securityDeposit: securityDeposit,
      bedrooms: bedrooms,
      bathrooms: bathrooms,
      balconies: balconies,
      floor: floor,
      totalFloors: totalFloors,
      area: area,
      landArea: area,
      landAreaUnit: areaUnit,
      propertyType: propertyType,
      furnishing: furnishing,
      parking: parking,
      petFriendly: petFriendly,
      imageUrl: source.imageUrl,
      isAvailable: isAvailable,
      isVerified: source.isVerified,
      totalViews: source.totalViews,
      pendingVisits: source.pendingVisits,
      createdAt: source.createdAt,
      views: source.views,
      favorites: source.favorites,
      visitRequests: source.visitRequests,
    );

    try {
      await ref
          .read(ownerProvider.notifier)
          .updateProperty(
            updated,
            area: area,
            areaUnit: areaUnit,
            bathrooms: bathrooms,
            bedrooms: bedrooms,
            balconies: balconies,
            floor: floor,
            totalFloors: totalFloors,
            country: countryController.text.trim(),
            furnishing: furnishing,
            landmark: landmarkController.text.trim().isEmpty
                ? null
                : landmarkController.text.trim(),
            latitude: selectedLocation?.latitude,
            longitude: selectedLocation?.longitude,
            parking: parking,
            petFriendly: petFriendly,
            pincode: pincodeController.text.trim(),
            securityDeposit: securityDeposit,
            stateName: stateController.text.trim(),
            dailyRentEnabled: dailyRentEnabled,
            dailyRent: dailyRent,
            amenityIds: selectedAmenityIds.toList(),
          );

      if (newImagesBySection.isNotEmpty) {
        await PropertyImageApi(ref.read(dioProvider)).uploadSectionImages(
          propertyId: source.id,
          imagesBySection: newImagesBySection,
          assignFirstAsPrimary: false,
        );
      }

      var submittedForReview = false;
      if (termsAccepted) {
        try {
          await ref
              .read(dioProvider)
              .post(
                '/properties/${source.id}/submit',
                data: {'accepted': true},
              );
          submittedForReview = true;
        } catch (_) {
          // The property is saved, but remains a draft if submission fails.
          // The backend enforces the minimum of one uploaded photo.
        }
      }

      if (!mounted) return;
      final message = submittedForReview
          ? 'Property updated and submitted for admin approval.'
          : termsAccepted
          ? 'Property updated and saved as a draft. Check that at least one photo is uploaded, then try submitting again.'
          : 'Property updated and saved as a draft. Accept the Terms & Conditions to submit it for admin approval.';
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(message)));
      Navigator.pop(context, true);
    } catch (error) {
      if (mounted) {
        _showError('${context.tr('updatePropertyFailed')}: $error');
      }
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  String? _required(String? value) =>
      value == null || value.trim().isEmpty ? context.tr('required') : null;

  String? _number(String? value) {
    if (_required(value) != null) return context.tr('required');
    return double.tryParse(value!.trim()) == null
        ? context.tr('validNumber')
        : null;
  }

  String? _integer(String? value) {
    if (_required(value) != null) return context.tr('required');
    return int.tryParse(value!.trim()) == null
        ? context.tr('validNumber')
        : null;
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), backgroundColor: Colors.red),
    );
  }

  Widget _field(
    TextEditingController controller,
    String label, {
    TextInputType? keyboardType,
    int maxLines = 1,
    String? Function(String?)? validator,
  }) {
    return TextFormField(
      controller: controller,
      keyboardType: keyboardType,
      maxLines: maxLines,
      decoration: InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
      ),
      validator: validator ?? _required,
    );
  }

  @override
  void dispose() {
    for (final controller in [
      titleController,
      descriptionController,
      rentController,
      dailyRentController,
      securityDepositController,
      addressController,
      localityController,
      landmarkController,
      cityController,
      stateController,
      countryController,
      pincodeController,
      bedroomsController,
      bathroomsController,
      balconiesController,
      floorController,
      totalFloorsController,
      areaController,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    const gap = SizedBox(height: 16);

    return Scaffold(
      appBar: AppBar(title: Text(context.tr('editProperty'))),
      body: detailsLoading
          ? const Center(child: CircularProgressIndicator())
          : Form(
              key: _formKey,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  _field(titleController, context.tr('propertyTitle')),
                  gap,
                  _field(
                    descriptionController,
                    context.tr('description'),
                    maxLines: 4,
                  ),
                  gap,
                  _field(
                    rentController,
                    context.tr('monthlyRent'),
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    validator: _number,
                  ),
                  gap,
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(context.tr('dailyRentAvailable')),
                    subtitle: Text(context.tr('perDayRentDescription')),
                    value: dailyRentEnabled,
                    onChanged: loading
                        ? null
                        : (value) => setState(() => dailyRentEnabled = value),
                  ),
                  if (dailyRentEnabled) ...[
                    _field(
                      dailyRentController,
                      context.tr('dailyRent'),
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      validator: _number,
                    ),
                    gap,
                  ],
                  _field(
                    securityDepositController,
                    context.tr('securityDeposit'),
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    validator: _number,
                  ),
                  gap,
                  DropdownButtonFormField<String>(
                    initialValue: propertyType,
                    decoration: InputDecoration(
                      labelText: context.tr('propertyType'),
                      border: const OutlineInputBorder(),
                    ),
                    items:
                        const {
                          'Apartment': 'apartment',
                          'House': 'house',
                          'Villa': 'villa',
                          'Studio': 'studio',
                          'Room': 'room',
                          'PG': 'pg',
                        }.entries.map((entry) {
                          return DropdownMenuItem(
                            value: entry.key,
                            child: Text(context.tr(entry.value)),
                          );
                        }).toList(),
                    onChanged: loading
                        ? null
                        : (value) => setState(() => propertyType = value!),
                  ),
                  gap,
                  DropdownButtonFormField<String>(
                    initialValue: furnishing,
                    decoration: InputDecoration(
                      labelText: context.tr('furnishing'),
                      border: const OutlineInputBorder(),
                    ),
                    items:
                        const {
                          'Unfurnished': 'unfurnished',
                          'Semi Furnished': 'semiFurnished',
                          'Fully Furnished': 'fullyFurnished',
                        }.entries.map((entry) {
                          return DropdownMenuItem(
                            value: entry.key,
                            child: Text(context.tr(entry.value)),
                          );
                        }).toList(),
                    onChanged: loading
                        ? null
                        : (value) => setState(() => furnishing = value!),
                  ),
                  gap,
                  Row(
                    children: [
                      Expanded(
                        child: _field(
                          bedroomsController,
                          context.tr('bedrooms'),
                          keyboardType: TextInputType.number,
                          validator: _integer,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: _field(
                          bathroomsController,
                          context.tr('bathrooms'),
                          keyboardType: TextInputType.number,
                          validator: _integer,
                        ),
                      ),
                    ],
                  ),
                  gap,
                  Row(
                    children: [
                      Expanded(
                        child: _field(
                          balconiesController,
                          'Balconies',
                          keyboardType: TextInputType.number,
                          validator: _integer,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: _field(
                          floorController,
                          'Floor',
                          keyboardType: TextInputType.number,
                          validator: _integer,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: _field(
                          totalFloorsController,
                          'Total floors',
                          keyboardType: TextInputType.number,
                          validator: _integer,
                        ),
                      ),
                    ],
                  ),
                  gap,
                  _field(
                    areaController,
                    context.tr('areaSqFt'),
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    validator: _number,
                  ),
                  DropdownButtonFormField<String>(
                    initialValue: areaUnit,
                    decoration: const InputDecoration(
                      labelText: 'Area unit',
                      border: OutlineInputBorder(),
                    ),
                    items: areaUnits.entries
                        .map(
                          (entry) => DropdownMenuItem(
                            value: entry.key,
                            child: Text(entry.value),
                          ),
                        )
                        .toList(),
                    onChanged: loading
                        ? null
                        : (value) {
                            if (value != null) setState(() => areaUnit = value);
                          },
                  ),
                  const SizedBox(height: 24),
                  Text(
                    'Amenities',
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 8),
                  if (amenitiesLoading)
                    const Center(child: CircularProgressIndicator())
                  else if (amenitiesError != null)
                    Row(
                      children: [
                        Expanded(child: Text(amenitiesError!)),
                        TextButton(
                          onPressed: _loadAmenities,
                          child: const Text('Retry'),
                        ),
                      ],
                    )
                  else
                    ...amenities
                        .where((amenity) {
                          final normalized =
                              amenity['name']
                                  ?.toString()
                                  .trim()
                                  .toLowerCase() ??
                              '';
                          return normalized != 'parking' &&
                              normalized != 'covered parking' &&
                              normalized != 'pet friendly';
                        })
                        .map((amenity) {
                          final id = amenity['id'].toString();
                          final name =
                              amenity['name']?.toString().trim() ?? 'Amenity';
                          final normalized = name.toLowerCase();
                          final selected =
                              normalized == 'parking' ||
                                  normalized == 'covered parking'
                              ? parking
                              : normalized == 'pet friendly'
                              ? petFriendly
                              : selectedAmenityIds.contains(id);
                          return SwitchListTile.adaptive(
                            contentPadding: EdgeInsets.zero,
                            dense: true,
                            title: Text(name),
                            value: selected,
                            onChanged: loading
                                ? null
                                : (value) => setState(() {
                                    if (normalized == 'parking' ||
                                        normalized == 'covered parking')
                                      parking = value;
                                    else if (normalized == 'pet friendly')
                                      petFriendly = value;
                                    else if (value)
                                      selectedAmenityIds.add(id);
                                    else
                                      selectedAmenityIds.remove(id);
                                  }),
                          );
                        }),
                  const SizedBox(height: 24),
                  Text(
                    context.tr('propertyLocation'),
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: loading ? null : _useCurrentLocation,
                          icon: const Icon(Icons.my_location),
                          label: Text(context.tr('useCurrent')),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: loading ? null : _pickLocation,
                          icon: const Icon(Icons.map_outlined),
                          label: Text(context.tr('chooseOnMap')),
                        ),
                      ),
                    ],
                  ),
                  if (selectedLocation != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text(
                        '${context.tr('coordinates')}: '
                        '${selectedLocation!.latitude.toStringAsFixed(6)}, '
                        '${selectedLocation!.longitude.toStringAsFixed(6)}',
                      ),
                    ),
                  gap,
                  _field(addressController, context.tr('address')),
                  gap,
                  _field(localityController, context.tr('locality')),
                  gap,
                  _field(
                    landmarkController,
                    context.tr('landmark'),
                    validator: (_) => null,
                  ),
                  gap,
                  _field(cityController, context.tr('city')),
                  gap,
                  _field(stateController, context.tr('state')),
                  gap,
                  _field(countryController, context.tr('country')),
                  gap,
                  _field(
                    pincodeController,
                    context.tr('pincode'),
                    keyboardType: TextInputType.number,
                  ),
                  const SizedBox(height: 8),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(context.tr('parking')),
                    value: parking,
                    onChanged: loading
                        ? null
                        : (value) => setState(() => parking = value),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(context.tr('petFriendly')),
                    value: petFriendly,
                    onChanged: loading
                        ? null
                        : (value) => setState(() => petFriendly = value),
                  ),
                  if (!widget.property.isVerified)
                    const Padding(
                      padding: EdgeInsets.only(top: 8),
                      child: Text(
                        'This property is pending admin approval. Owner edits require approval before the listing becomes public again.',
                      ),
                    ),
                  const SizedBox(height: 24),
                  Text(
                    'Video tour',
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'One MP4, MOV or M4V video • up to 60 seconds • 100 MB',
                  ),
                  const SizedBox(height: 10),
                  Card(
                    child: ListTile(
                      leading: videoLoading
                          ? const SizedBox.square(
                              dimension: 24,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : Icon(
                              videoUrl.isEmpty
                                  ? Icons.video_call_outlined
                                  : Icons.check_circle_outline,
                            ),
                      title: Text(
                        videoUrl.isEmpty
                            ? 'No video tour uploaded'
                            : 'Video tour ready',
                      ),
                      subtitle: Text(
                        videoUrl.isEmpty
                            ? 'Add a short walkthrough for tenants.'
                            : 'Upload another video to replace the current one.',
                      ),
                      trailing: videoUrl.isEmpty
                          ? null
                          : IconButton(
                              tooltip: 'Delete video',
                              onPressed: videoLoading ? null : _deleteVideo,
                              icon: const Icon(Icons.delete_outline),
                            ),
                      onTap: videoLoading ? null : _pickAndUploadVideo,
                    ),
                  ),
                  OutlinedButton.icon(
                    onPressed: videoLoading ? null : _pickAndUploadVideo,
                    icon: const Icon(Icons.upload_file),
                    label: Text(
                      videoUrl.isEmpty
                          ? 'Upload video tour'
                          : 'Replace video tour',
                    ),
                  ),
                  const SizedBox(height: 24),
                  Text(
                    context.tr('propertyPhotos'),
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 8),
                  if (imagesLoading)
                    const Center(child: CircularProgressIndicator())
                  else if (imagesLoadFailed)
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Existing property photos could not be loaded. '
                          'Please retry before editing photos.',
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton.icon(
                          onPressed: _loadImages,
                          icon: const Icon(Icons.refresh),
                          label: const Text('Retry loading photos'),
                        ),
                      ],
                    )
                  else
                    SectionedPropertyImagePicker(
                      initialImages: existingImagesBySection,
                      onDeleteExisting: _deleteExistingImage,
                      onImagesChanged: (images) {
                        newImagesBySection = images;
                      },
                    ),
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    value: termsAccepted,
                    onChanged: loading
                        ? null
                        : (value) =>
                              setState(() => termsAccepted = value ?? false),
                    title: const Text('I agree to the Terms & Conditions'),
                    subtitle: TextButton(
                      style: TextButton.styleFrom(
                        padding: EdgeInsets.zero,
                        alignment: Alignment.centerLeft,
                      ),
                      onPressed: () async {
                        final uri = Uri.parse('https://rentitease.com/terms');
                        await launchUrl(
                          uri,
                          mode: LaunchMode.externalApplication,
                        );
                      },
                      child: const Text('Read Terms & Conditions'),
                    ),
                  ),
                  const SizedBox(height: 24),
                  SizedBox(
                    height: 52,
                    child: FilledButton.icon(
                      onPressed: loading ? null : _updateProperty,
                      icon: loading
                          ? const SizedBox.square(
                              dimension: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Icon(Icons.save),
                      label: Text(
                        loading
                            ? context.tr('updating')
                            : context.tr('updateProperty'),
                      ),
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}
