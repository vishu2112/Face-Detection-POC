import React, { useState } from 'react';
import { Upload, FileImage, X, CheckCircle2 } from 'lucide-react';

const IDUpload = ({ onUpload, onBack }) => {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file && file.type.startsWith('image/')) {
      setSelectedFile(file);
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
      setSelectedFile(file);
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
    }
  };

  const clearSelection = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
  };

  const handleConfirm = () => {
    if (selectedFile) {
      onUpload(selectedFile);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center p-6 bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-lg">
      <h2 className="text-2xl font-bold text-gray-800 dark:text-white mb-2">Upload ID Card</h2>
      <p className="text-gray-500 dark:text-gray-400 mb-6 text-center text-sm">Please upload a clear picture of your government-issued ID card.</p>
      
      {!previewUrl ? (
        <label 
          className="w-full relative flex flex-col items-center justify-center h-48 border-2 border-dashed border-indigo-300 dark:border-indigo-500/30 rounded-xl bg-indigo-50 dark:bg-indigo-900/10 cursor-pointer hover:bg-indigo-100 dark:hover:bg-indigo-900/20 transition-colors group"
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          <div className="flex flex-col items-center justify-center pt-5 pb-6">
            <Upload className="w-10 h-10 mb-3 text-indigo-500 group-hover:scale-110 transition-transform" />
            <p className="mb-2 text-sm text-gray-600 dark:text-gray-300">
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">Click to upload</span> or drag and drop
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">PNG, JPG or JPEG (MAX. 5MB)</p>
          </div>
          <input type="file" className="hidden" accept="image/*" onChange={handleFileChange} />
        </label>
      ) : (
        <div className="w-full relative rounded-xl overflow-hidden shadow-md">
          <img src={previewUrl} alt="ID Preview" className="w-full h-48 object-cover" />
          <button 
            onClick={clearSelection}
            className="absolute top-2 right-2 p-1.5 bg-black/50 hover:bg-black/70 text-white rounded-full backdrop-blur-sm transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-3">
            <div className="flex items-center gap-2 text-white">
              <FileImage className="w-4 h-4" />
              <span className="text-sm font-medium truncate">{selectedFile.name}</span>
            </div>
          </div>
        </div>
      )}

      <div className="flex w-full gap-3 mt-8">
        <button
          onClick={onBack}
          className="flex-1 px-4 py-2.5 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 rounded-xl font-medium hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
        >
          Back
        </button>
        <button
          onClick={handleConfirm}
          disabled={!selectedFile}
          className={`flex-1 px-4 py-2.5 rounded-xl font-medium flex items-center justify-center gap-2 transition-all shadow-md
            ${selectedFile 
              ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-600/20' 
              : 'bg-gray-100 dark:bg-gray-700 text-gray-400 cursor-not-allowed shadow-none'}`}
        >
          <CheckCircle2 className="w-5 h-5" />
          Confirm Upload
        </button>
      </div>
    </div>
  );
};

export default IDUpload;
