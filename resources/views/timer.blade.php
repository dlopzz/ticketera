@extends('layouts.app')

@section('title', 'Time Tracker')

@push('styles')
    <link rel="stylesheet" href="{{ asset('css/timer.css') }}">
@endpush

@section('content')
    <div id="timer-app"></div>
@endsection

@push('scripts')
    <script src="https://unpkg.com/vue@3/dist/vue.global.prod.js"></script>
    <script src="{{ asset('js/utils.js') }}"></script>
    <script src="{{ asset('js/timer.js') }}"></script>
@endpush
