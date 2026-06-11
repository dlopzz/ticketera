<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\TimerController;
use App\Http\Controllers\ReportesController;

Route::get('/', [TimerController::class, 'index']);
Route::get('/reportes', [ReportesController::class, 'index']);
