import express from 'express';
import {
  getPosts,
  getPostById,
  createPost,
  updatePost,
  deletePost,
  upload,
} from '../controllers/postController.js';
import { isAuthenticated, isAdmin } from '../middleware/isAuthenticated.js';

const router = express.Router();

router.get('/', getPosts);
router.get('/:id', getPostById);

router.post('/', isAuthenticated, isAdmin, upload.array('images', 10), createPost);
router.put('/:id', isAuthenticated, isAdmin, upload.array('images', 10), updatePost);
router.patch('/:id', isAuthenticated, isAdmin, upload.array('images', 10), updatePost);
router.delete('/:id', isAuthenticated, isAdmin, deletePost);

export default router;
