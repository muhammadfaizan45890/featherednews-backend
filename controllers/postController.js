import mongoose from 'mongoose';
import slugify from 'slugify';
import cloudinary from '../config/cloudinary.js';
import multer from 'multer';
import { Post } from '../models/Post.js';

// ─── Multer (memory storage) ─────────────────────────────────
const storage = multer.memoryStorage();

export const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB per image
});

// ─── Upload Buffer to Cloudinary ─────────────────────────────
const uploadBufferToCloudinary = (buffer) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'featherednews/posts', resource_type: 'image' },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
};

// ─── Unique Slug ─────────────────────────────────────────────
const generateUniqueSlug = async (title, excludeId = null) => {
  const baseSlug = slugify(title || 'post', { lower: true, strict: true });
  let slug = baseSlug;
  let counter = 1;

  while (true) {
    const query = { slug };
    if (excludeId) query._id = { $ne: excludeId };
    const exists = await Post.findOne(query);
    if (!exists) return slug;
    slug = `${baseSlug}-${counter++}`;
  }
};

// ─── Auto-cleanup stale `sku_1` unique index if it exists ────
export const ensurePostIndexes = async () => {
  try {
    const indexes = await Post.collection.indexes();
    const hasStaleSku = indexes.find((idx) => idx.name === 'sku_1');
    if (hasStaleSku) {
      await Post.collection.dropIndex('sku_1');
      console.log('✅ Dropped stale unique index: sku_1');
    }
  } catch (err) {
    if (err.code !== 26 && err.codeName !== 'NamespaceNotFound') {
      console.warn('Index cleanup skipped:', err.message);
    }
  }
};

// ─── GET /api/posts ──────────────────────────────────────────
export const getPosts = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      sort = 'desc',
      category,
      search,
      published = 'true',
    } = req.query;

    const filter = {};
    if (category && category !== 'All') filter.category = category;
    if (published === 'true') filter.isPublished = true;
    else if (published === 'false') filter.isPublished = false;

    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } },
        { authorName: { $regex: search, $options: 'i' } },
      ];
    }

    const pageNum = parseInt(page, 10) || 1;
    const limitNum = parseInt(limit, 10) || 10;
    const skip = (pageNum - 1) * limitNum;
    const sortOrder = sort === 'asc' ? 1 : -1;

    const [posts, total] = await Promise.all([
      Post.find(filter)
        .populate('author', 'fullname email avatar')
        .sort({ createdAt: sortOrder })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Post.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: posts,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
        hasMore: pageNum * limitNum < total,
      },
    });
  } catch (error) {
    console.error('Error in getPosts:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch posts', error: error.message });
  }
};

// ─── GET /api/posts/:id ──────────────────────────────────────
export const getPostById = async (req, res) => {
  try {
    const { id } = req.params;
    const isObjectId = mongoose.Types.ObjectId.isValid(id);

    const post = isObjectId
      ? await Post.findById(id).populate('author', 'fullname email avatar')
      : await Post.findOne({ slug: id }).populate('author', 'fullname email avatar');

    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    res.json({ success: true, data: post });
  } catch (error) {
    console.error('Error in getPostById:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch post', error: error.message });
  }
};

// ─── POST /api/posts ─────────────────────────────────────────
export const createPost = async (req, res) => {
  try {
    const { title, category, description, isPublished } = req.body;

    console.log('▶️ createPost started');
    console.log('   body:', { title, category, description, isPublished });
    console.log('   files count:', req.files?.length || 0);
    console.log('   user id:', req.user?._id);

    if (!title || !category || !description) {
      return res.status(400).json({
        success: false,
        message: 'Title, category, and description are required',
      });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one image is required',
      });
    }

    if (!req.user || !req.user._id) {
      return res.status(401).json({
        success: false,
        message: 'User not authenticated',
      });
    }

    // 1. Upload files to Cloudinary
    console.log('1️⃣ Uploading files to Cloudinary...');
    const uploadResults = await Promise.all(
      req.files.map((file) => uploadBufferToCloudinary(file.buffer))
    );
    const imageUrls = uploadResults.map((r) => r.secure_url);
    console.log('2️⃣ Cloudinary URLs:', imageUrls);

    const author = req.user._id;
    const authorName = req.user.fullname || req.user.email || 'Admin';

    // 2. Generate slug
    console.log('3️⃣ Generating unique slug...');
    const slug = await generateUniqueSlug(title);
    console.log('   slug:', slug);

    // 3. Save post
    console.log('4️⃣ Saving post to MongoDB...');
    const post = new Post({
      title: title.trim(),
      slug,
      category: category.trim(),
      images: imageUrls,
      description,
      author,
      authorName,
      isPublished:
        isPublished === undefined
          ? true
          : isPublished === 'true' || isPublished === true,
    });

    await post.save();
    await post.populate('author', 'fullname email avatar');
    console.log('5️⃣ Post saved successfully:', post._id);

    res.status(201).json({ success: true, data: post });
  } catch (error) {
    console.error('❌ Error in createPost:', {
      name: error.name,
      message: error.message,
      code: error.code,
      errors: error.errors,
      stack: error.stack,
    });

    if (error.code === 11000 && error.message?.includes('sku_1')) {
      return res.status(500).json({
        success: false,
        message:
          'Stale database index "sku_1" detected. Please drop it in MongoDB Atlas (posts → Indexes → sku_1).',
        error: error.message,
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to create post',
      error: error.message,
    });
  }
};

// ─── PATCH / PUT /api/posts/:id ──────────────────────────────
export const updatePost = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    console.log('🛠 updatePost body:', updates, '| files:', req.files?.length || 0);

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid post ID' });
    }

    const filtered = {};

    if (updates.title !== undefined) filtered.title = updates.title;
    if (updates.category !== undefined) filtered.category = updates.category;
    if (updates.description !== undefined) filtered.description = updates.description;

    if (updates.isPublished !== undefined) {
      filtered.isPublished =
        updates.isPublished === 'true' || updates.isPublished === true;
    }

    let existingImages = [];
    if (updates.images !== undefined) {
      if (Array.isArray(updates.images)) {
        existingImages = updates.images;
      } else if (typeof updates.images === 'string') {
        if (updates.images.trim().startsWith('[')) {
          try {
            const parsed = JSON.parse(updates.images);
            if (Array.isArray(parsed)) existingImages = parsed;
          } catch {
            existingImages = [updates.images];
          }
        } else {
          existingImages = [updates.images];
        }
      }
    }

    let newUrls = [];
    if (req.files && req.files.length > 0) {
      const uploadResults = await Promise.all(
        req.files.map((file) => uploadBufferToCloudinary(file.buffer))
      );
      newUrls = uploadResults.map((r) => r.secure_url);
    }

    if (updates.images !== undefined || (req.files && req.files.length > 0)) {
      filtered.images = [...existingImages, ...newUrls];

      if (filtered.images.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Images must be a non-empty array',
        });
      }
    }

    if (Object.keys(filtered).length === 0) {
      return res.status(400).json({ success: false, message: 'No valid fields to update' });
    }

    if (filtered.title) {
      filtered.slug = await generateUniqueSlug(filtered.title, id);
    }

    const post = await Post.findByIdAndUpdate(
      id,
      filtered,
      { new: true, runValidators: true }
    ).populate('author', 'fullname email avatar');

    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    res.json({ success: true, data: post });
  } catch (error) {
    console.error('Update post error:', error);
    res.status(500).json({ success: false, message: 'Failed to update post', error: error.message });
  }
};

// ─── DELETE /api/posts/:id ───────────────────────────────────
export const deletePost = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid post ID' });
    }

    const post = await Post.findById(id);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    await post.deleteOne();
    res.json({ success: true, message: 'Post deleted successfully' });
  } catch (error) {
    console.error('Error in deletePost:', error);
    res.status(500).json({ success: false, message: 'Failed to delete post', error: error.message });
  }
};
