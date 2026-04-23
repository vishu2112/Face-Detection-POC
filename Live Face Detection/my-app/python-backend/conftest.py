"""conftest.py — Adds the python-backend root to sys.path so tests can import app modules."""
import sys
import os

# Add the python-backend root directory to the path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))
